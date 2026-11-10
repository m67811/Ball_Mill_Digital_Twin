import struct
import time
import unittest
from unittest.mock import patch

import plc_bridge


class FakeClient:
    def __init__(self, signature):
        self.signature = signature
        self.writes = []

    def db_read(self, db, start, size):
        assert (db, start, size) == (102, 0, 4)
        return self.signature

    def db_write(self, db, start, data):
        self.writes.append((db, start, bytes(data)))


class ExtendedTelemetryTests(unittest.TestCase):
    def setUp(self):
        self.bridge = plc_bridge.PlcBridge()
        self.client = FakeClient(struct.pack('>I', plc_bridge.EXTENDED_MAGIC))
        self.bridge.client = self.client
        self.extended = {name: index + 0.5 for index, name in enumerate(plc_bridge.EXTENDED_FIELDS)}
        self.extended.update(oilPressureBar=2.5, oilTempC=30.0, lubricationPumpOn=True, lubricationReady=False)

    def tearDown(self):
        with self.bridge.lock:
            self.bridge.client = None

    def write(self, data=None):
        return self.bridge.write_model_telemetry(12, 361, self.extended if data is None else data)

    def test_disabled_never_touches_extended_db(self):
        with patch.object(plc_bridge, 'EXTENDED_DB', None):
            self.write()
        self.assertEqual([item[:2] for item in self.client.writes], [(100, 6)])

    def test_stale_model_write_cannot_reach_a_new_connection(self):
        self.bridge.connection_id = 2
        with self.assertRaisesRegex(RuntimeError, 'устаревшая'):
            self.bridge.write_model_telemetry(12, 0, self.extended, expected_connection_id=1)
        self.assertEqual(self.client.writes, [])

    def test_enabled_writes_expected_real_offsets(self):
        with patch.object(plc_bridge, 'EXTENDED_DB', 102):
            status = self.write()
        self.assertEqual([item[:2] for item in self.client.writes], [(100, 6), (102, 4)])
        data = struct.unpack('>9fI2f2i', self.client.writes[1][2])
        self.assertEqual(data, (*(self.extended[name] for name in plc_bridge.EXTENDED_FIELDS), 1, 2.5, 30.0, 1, 0))
        with patch.object(plc_bridge, 'EXTENDED_DB', 102):
            self.write()
        self.assertEqual(struct.unpack('>I', self.client.writes[-1][2][36:40]), (2,))
        self.assertIsNotNone(status['extended']['updatedAt'])
        self.assertIsNone(status['extended']['error'])
        self.assertEqual(status['extended']['values']['motorCurrentA'], self.extended['motorCurrentA'])
        self.assertEqual(status['extended']['values']['updateCounter'], 1)
        self.assertTrue(status['extended']['values']['lubricationPumpOn'])

    def test_bad_signature_or_invalid_data_never_writes_db102(self):
        self.client.signature = bytes(4)
        with patch.object(plc_bridge, 'EXTENDED_DB', 102):
            status = self.write()
            self.assertIn('сигнатура', status['extended']['error'])
            self.client.signature = struct.pack('>I', plc_bridge.EXTENDED_MAGIC)
            invalid = dict(self.extended, motorCurrentA=float('nan'))
            status = self.write(invalid)
            self.assertIn('некорректные', status['extended']['error'])
        self.assertTrue(all(db == 100 for db, _, _ in self.client.writes))

    def test_control_db_is_validated_without_breaking_existing_db_reads(self):
        class ReadClient:
            def __init__(self):
                self.control = struct.pack('>I B 3x f', plc_bridge.CONTROL_MAGIC, 3, 15.0)

            def db_read(self, db, start, size):
                if db == 100:
                    return bytes(14)
                if db == 101:
                    return bytes(1)
                if db == 103:
                    return self.control
                raise AssertionError(db)

        self.bridge.client = client = ReadClient()
        with patch.object(plc_bridge, 'CONTROL_DB', 103):
            self.bridge._read()
            self.assertTrue(self.bridge.control['valid'])
            self.assertTrue(self.bridge.control['pumpOn'])
            self.assertEqual(self.bridge.control['targetRpm'], 15.0)
            client.control = struct.pack('>I B 3x f', plc_bridge.CONTROL_MAGIC, 0, 17.0)
            self.bridge._read()
            self.assertFalse(self.bridge.control['speedEnabled'])
            self.assertEqual(self.bridge.control['targetRpm'], 17.0, 'show stored target even when PLC speed is disabled')
            client.control = struct.pack('>I B 3x f', 0, 3, 15.0)
            self.bridge._read()
            self.assertFalse(self.bridge.control['valid'])
            client.control = struct.pack('>I B 3x f', plc_bridge.CONTROL_MAGIC, 3, float('nan'))
            self.bridge._read()
            self.assertFalse(self.bridge.control['valid'])

    def test_lost_connection_discards_pending_bits_and_rejects_double_connect(self):
        class BrokenClient:
            def db_read(self, *_args):
                raise RuntimeError('disconnected')

            def disconnect(self):
                pass

        self.bridge.client = BrokenClient()
        self.bridge.pulses = {1: time.monotonic() + 30}
        self.bridge.owns_ready = True
        with self.assertRaisesRegex(RuntimeError, 'отключите'):
            self.bridge.connect('127.0.0.1', 0, 1, 102)
        deadline = time.monotonic() + 2
        while self.bridge.client is not None and time.monotonic() < deadline:
            time.sleep(.02)
        self.assertIsNone(self.bridge.client)
        self.assertEqual(self.bridge.pulses, {})
        self.assertFalse(self.bridge.owns_ready)


if __name__ == '__main__':
    unittest.main()
