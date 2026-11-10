"""Exercise the SCL source's control flow with a limited scan interpreter.

This is not a Siemens SCL compiler and does not validate TIA's type system.
"""
from pathlib import Path
import re
import unittest


def compile_training_source():
    source = (Path(__file__).resolve().parents[1] / 'tia_sources' / 'MillTrainingInterlock.scl').read_text(encoding='utf-8')
    body = source.split('\nBEGIN\n', 1)[1].split('\nEND_FUNCTION_BLOCK', 1)[0]
    logical_lines = []
    pending = ''
    for raw in body.splitlines():
        part = raw.split('//', 1)[0].strip()
        if not part:
            continue
        pending += (' ' if pending else '') + part
        if part.endswith(';') or part.endswith('THEN') or part == 'ELSE':
            logical_lines.append(pending)
            pending = ''
    if pending:
        raise ValueError('Unterminated SCL statement: ' + pending)

    def expression(text):
        text = text.replace('#FreshnessTimer.Q', 'timer.q')
        text = re.sub(r'#([A-Za-z][A-Za-z0-9]*)', r"v['\1']", text)
        text = text.replace('<>', '!=')
        text = re.sub(r'(?<![<>!:=])=(?!=)', '==', text)
        for source_word, target in [('AND', 'and'), ('OR', 'or'), ('NOT', 'not'), ('TRUE', 'True'), ('FALSE', 'False')]:
            text = re.sub(r'\b' + source_word + r'\b', target, text)
        return text

    lines = ['def scan(v, timer, dt):']
    indent = 1
    for line in logical_lines:
        if line == 'END_IF;':
            indent -= 1
            continue
        if line.startswith('ELSIF '):
            indent -= 1
            output = 'elif ' + expression(line[6:-5]) + ':'
        elif line.startswith('IF '):
            output = 'if ' + expression(line[3:-5]) + ':'
        elif line == 'ELSE':
            indent -= 1
            output = 'else:'
        elif line.startswith('#FreshnessTimer('):
            match = re.fullmatch(r'#FreshnessTimer\(IN := (.*), PT := T#3s\);', line)
            if not match:
                raise ValueError('Unsupported timer invocation')
            output = 'timer.step(' + expression(match.group(1)) + ', dt)'
        else:
            match = re.fullmatch(r'#([A-Za-z][A-Za-z0-9]*) := (.*);', line)
            if not match:
                raise ValueError('Unsupported SCL statement: ' + line)
            output = f"v['{match.group(1)}'] = " + expression(match.group(2))
        lines.append('    ' * indent + output)
        if output.endswith(':'):
            indent += 1
    if indent != 1:
        raise ValueError('Unbalanced SCL IF statements')
    scope = {}
    exec('\n'.join(lines), {'__builtins__': {}}, scope)
    return scope['scan']


class Ton:
    def __init__(self):
        self.elapsed = 0.0
        self.q = False

    def step(self, enabled, delta):
        self.elapsed = self.elapsed + delta if enabled else 0
        self.q = self.elapsed >= 3


class InterlockSourceTests(unittest.TestCase):
    def setUp(self):
        self.scan = compile_training_source()
        self.timer = Ton()
        self.v = dict.fromkeys(['PreviousCounter', 'AlarmCode', 'UpdateCounter'], 0)
        self.v.update(dict.fromkeys(['Enable', 'StartRequest', 'StopRequest', 'ResetRequest', 'EmergencyStop',
                                    'MotorReady', 'SchemaValid', 'PumpOn', 'MotorRun', 'CanStart',
                                    'DataFresh', 'AlarmLatched', 'SeenUpdate', 'PreviousStart'], False))
        self.v.update(OilPressureBar=0.0, MotorCurrentA=0.0, MotorTempC=25.0, GearboxTempC=25.0, VibrationMmS=0.0)

    def step(self, dt=.1, **inputs):
        self.v.update(inputs)
        self.scan(self.v, self.timer, dt)
        return self.v

    def ready(self):
        self.step(Enable=True, SchemaValid=True, MotorReady=True, PumpOn=True, OilPressureBar=2.0, UpdateCounter=1)

    def start(self):
        self.step(StartRequest=True)
        self.step(StartRequest=False)
        self.assertTrue(self.v['MotorRun'])

    def test_start_requires_fresh_data_pressure_and_a_new_edge(self):
        self.step(Enable=True, SchemaValid=True, MotorReady=True, StartRequest=True)
        self.assertFalse(self.v['MotorRun'])
        self.step(StartRequest=False, UpdateCounter=1)
        self.step(StartRequest=True)
        self.assertFalse(self.v['MotorRun'])
        self.step(PumpOn=True, OilPressureBar=2.0)
        self.assertFalse(self.v['MotorRun'], 'held start must not restart')
        self.step(StartRequest=False)
        self.start()
        self.step(StartRequest=True, StopRequest=True)
        self.assertFalse(self.v['MotorRun'])
        self.step(StopRequest=False)
        self.assertFalse(self.v['MotorRun'], 'held start after stop must not restart')

    def test_low_pressure_latches_until_cause_removed_and_reset(self):
        self.ready()
        self.start()
        self.step(PumpOn=False, OilPressureBar=.2)
        self.assertEqual((self.v['MotorRun'], self.v['AlarmCode']), (False, 3))
        self.step(ResetRequest=True)
        self.assertTrue(self.v['AlarmLatched'])
        self.step(ResetRequest=False, PumpOn=True, OilPressureBar=2.0, UpdateCounter=2)
        self.step(ResetRequest=True)
        self.assertFalse(self.v['AlarmLatched'])
        self.step(ResetRequest=False)
        self.start()

    def test_stale_data_trip_and_schema_recovery_requires_new_counter(self):
        self.ready()
        self.start()
        self.step(dt=3.1)
        self.assertEqual((self.v['MotorRun'], self.v['AlarmCode']), (False, 2))
        self.step(ResetRequest=True)
        self.assertTrue(self.v['AlarmLatched'])
        self.step(SchemaValid=False, UpdateCounter=2)
        self.step(SchemaValid=True)
        self.assertFalse(self.v['DataFresh'])
        self.step(UpdateCounter=3)
        self.assertTrue(self.v['DataFresh'])
        self.assertFalse(self.v['AlarmLatched'])

    def test_temperature_and_emergency_faults(self):
        self.ready()
        self.start()
        self.step(MotorTempC=80.0)
        self.assertEqual((self.v['MotorRun'], self.v['AlarmCode']), (False, 5))
        self.step(ResetRequest=True)
        self.assertTrue(self.v['AlarmLatched'])
        self.step(MotorTempC=30.0, ResetRequest=False, UpdateCounter=2)
        self.step(ResetRequest=True)
        self.step(ResetRequest=False, EmergencyStop=True)
        self.assertEqual(self.v['AlarmCode'], 1)
        self.assertFalse(self.v['MotorRun'])

    def test_bad_sensor_value_and_disable_prevent_run(self):
        self.ready()
        self.step(MotorCurrentA=float('nan'), StartRequest=True)
        self.assertFalse(self.v['CanStart'])
        self.assertFalse(self.v['MotorRun'])
        self.step(MotorCurrentA=10.0, StartRequest=False)
        self.start()
        self.step(Enable=False)
        self.assertFalse(self.v['MotorRun'])
        self.step(Enable=True, StartRequest=True)
        self.assertFalse(self.v['DataFresh'])
        self.assertFalse(self.v['MotorRun'])


if __name__ == '__main__':
    unittest.main()
