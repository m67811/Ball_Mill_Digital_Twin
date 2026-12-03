"""End-to-end exchange against a local in-memory S7 server, never the live PLC."""
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import threading
import time
import unittest
from urllib.request import Request, urlopen
from unittest.mock import patch

import snap7
from snap7.type import SrvArea
import plc_bridge


class RealProtocolTests(unittest.TestCase):
    def test_model_bridge_and_s7_round_trip(self):
        server = snap7.server.Server(log=False)
        server.host = '127.0.0.1'
        blocks = {100: bytearray(14), 101: bytearray(1), 102: bytearray(60), 103: bytearray(12), 104: bytearray(56)}
        blocks[100][4] = 1
        blocks[101][0] = 1
        struct.pack_into('>I', blocks[102], 0, plc_bridge.EXTENDED_MAGIC)
        struct.pack_into('>IB3xf', blocks[103], 0, plc_bridge.CONTROL_MAGIC, 3, 12.0)
        struct.pack_into('>I', blocks[104], 0, plc_bridge.PLANT_MAGIC)
        for number, data in blocks.items():
            server.register_area(SrvArea.DB, number, data)
        server.start(tcp_port=0)
        s7_port = server.server_socket.getsockname()[1]
        web = plc_bridge.LocalBridgeServer(('127.0.0.1', 0), plc_bridge.Handler)
        thread = threading.Thread(target=web.serve_forever, daemon=True)
        thread.start()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            model_port = sock.getsockname()[1]
        root = Path(__file__).resolve().parents[1]
        env = {**os.environ, 'MILL_PLC_API': f'http://127.0.0.1:{web.server_port}/api/plc',
               'MILL_MODEL_PORT': str(model_port), 'MILL_MODEL_TOKEN': plc_bridge.MODEL_TOKEN}
        worker = None
        observer = snap7.client.Client()
        try:
            with patch.object(plc_bridge, 'EXTENDED_DB', 102), patch.object(plc_bridge, 'CONTROL_DB', 103), patch.object(plc_bridge, 'PLANT_DB', 104):
                plc_bridge.bridge.connect('127.0.0.1', 0, 1, s7_port)
                observer.connect('127.0.0.1', 0, 1, s7_port)
                worker = subprocess.Popen(['node', 'src/modelService.mjs'], cwd=root / 'mill-3d', env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                          creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
                def state():
                    with urlopen(f'http://127.0.0.1:{model_port}/api/model/state', timeout=1) as response:
                        return json.load(response)

                def wait_for(predicate, seconds=20):
                    until = time.monotonic() + seconds
                    while time.monotonic() < until:
                        try:
                            result = predicate()
                            if result:
                                return result
                        except (OSError, ValueError, KeyError):
                            pass
                        time.sleep(.15)
                    self.fail('Timed out waiting for model and S7 exchange')

                first = wait_for(lambda: (s if (s := state())['ready'] and s['telemetry']['oilPressureBar'] > .05 else None))
                self.assertTrue(first['telemetry']['lubricationPumpOn'])
                self.assertEqual(first['targetRpm'], 12)
                db = wait_for(lambda: (data if struct.unpack_from('>f', (data := bytes(observer.db_read(102, 0, 60))), 44)[0] > 0 else None))
                self.assertGreater(struct.unpack_from('>i', db, 40)[0], 0)
                self.assertGreater(struct.unpack_from('>f', db, 44)[0], 0)
                self.assertEqual(struct.unpack_from('>i', db, 52)[0], 1)
                plant_db = wait_for(lambda: (data if struct.unpack_from('>i', (data := bytes(observer.db_read(104, 0, 56))), 4)[0] > 0 else None))
                self.assertGreater(struct.unpack_from('>f', plant_db, 8)[0], 0)
                self.assertAlmostEqual(struct.unpack_from('>f', plant_db, 24)[0], 80.0, delta=0.1)
                self.assertTrue(plc_bridge.bridge.status()['plant']['fresh'])
                request = Request(f'http://127.0.0.1:{model_port}/api/model/plant',
                                  data=json.dumps({'settings': {'waterEnabled': True, 'aspirationEnabled': True,
                                                                 'returnPct': 40}}).encode(),
                                  headers={'Content-Type': 'application/json'}, method='POST')
                with urlopen(request, timeout=2) as response:
                    self.assertEqual(response.status, 200)
                plant_db = wait_for(lambda: (data if struct.unpack_from('>i', (data := bytes(observer.db_read(104, 0, 56))), 48)[0] == 1 else None))
                self.assertAlmostEqual(struct.unpack_from('>f', plant_db, 28)[0], 2.0, delta=0.01)
                self.assertAlmostEqual(struct.unpack_from('>f', plant_db, 32)[0], 5000.0, delta=0.01)
                self.assertAlmostEqual(struct.unpack_from('>f', plant_db, 40)[0], 40.0, delta=0.01)
                observer.db_write(104, 0, bytearray(4))
                wait_for(lambda: plc_bridge.bridge.status()['plant']['error'])
                self.assertFalse(plc_bridge.bridge.status()['plant']['fresh'])
                self.assertTrue(plc_bridge.bridge.status()['connected'])
                observer.db_write(104, 0, bytearray(struct.pack('>I', plc_bridge.PLANT_MAGIC)))
                wait_for(lambda: plc_bridge.bridge.status()['plant']['error'] is None)
                previous = struct.unpack_from('>f', bytes(observer.db_read(100, 0, 14)), 10)[0]
                observer.db_write(103, 0, bytearray(struct.pack('>IB3xf', plc_bridge.CONTROL_MAGIC, 2, 9.0)))
                changed = wait_for(lambda: (s if (s := state())['targetRpm'] == 9 and not s['telemetry']['lubricationPumpOn'] else None))
                self.assertTrue(changed['plcControl']['valid'])
                observer.db_write(103, 0, bytearray(struct.pack('>I', 0)))
                invalid = wait_for(lambda: (s if not (s := state())['plcControl']['valid'] else None))
                self.assertFalse(invalid['telemetry']['lubricationPumpOn'])
                observer.db_write(102, 0, bytearray(struct.pack('>I', 0)))
                wait_for(lambda: plc_bridge.bridge.status()['extended']['error'])
                self.assertTrue(plc_bridge.bridge.status()['connected'])
                wait_for(lambda: abs(struct.unpack_from('>f', bytes(observer.db_read(100, 0, 14)), 10)[0] - previous) > .1)
                plc_bridge.bridge.disconnect()
                wait_for(lambda: not state()['connected'])
                observer.db_write(101, 0, bytearray([0]))
                observer.db_write(100, 6, bytearray(struct.pack('>ff', 0.0, 123.0)))
                observer.db_write(102, 0, bytearray(struct.pack('>I', plc_bridge.EXTENDED_MAGIC)))
                observer.db_write(103, 0, bytearray(struct.pack('>IB3xf', plc_bridge.CONTROL_MAGIC, 0, 12.0)))
                plc_bridge.bridge.connect('127.0.0.1', 0, 1, s7_port)
                restarted = wait_for(lambda: (s if (s := state())['connected'] and abs(s['telemetry']['angleDeg'] - 123) < .1 else None))
                self.assertAlmostEqual(restarted['telemetry']['rpm'], 0.0)
                self.assertIsNone(plc_bridge.bridge.status()['extended']['error'])
        finally:
            if worker is not None:
                worker.terminate()
                worker.wait(timeout=10)
            plc_bridge.bridge.disconnect()
            observer.disconnect()
            web.shutdown()
            web.server_close()
            server.stop()


if __name__ == '__main__':
    unittest.main()
