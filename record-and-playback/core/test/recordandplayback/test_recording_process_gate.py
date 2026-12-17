import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest import mock

GATE_PATH = (
    Path(__file__).resolve().parents[2]
    / "scripts"
    / "uplearn"
    / "recording_process_gate.py"
)
SPEC = importlib.util.spec_from_file_location("recording_process_gate", GATE_PATH)
assert SPEC and SPEC.loader
gate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(gate)


class FakeResponse:
    def __init__(self, body):
        self._body = body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback):
        return False

    def read(self):
        return self._body


class MeetingsTest(unittest.TestCase):
    def test_empty_meeting_list(self):
        xml = "<response><returncode>SUCCESS</returncode><meetings/></response>"
        self.assertEqual(gate.parse_meetings(xml), 0)

    def test_counts_every_meeting_including_breakouts(self):
        xml = """
        <response>
          <returncode>SUCCESS</returncode>
          <meetings>
            <meeting>
              <meetingID>class-a</meetingID>
              <meetingName>Class A</meetingName>
            </meeting>
            <meeting>
              <attendees/>
            </meeting>
            <meeting>
              <meetingID>breakout</meetingID>
              <meetingName>Breakout</meetingName>
              <attendees/>
            </meeting>
          </meetings>
        </response>
        """
        self.assertEqual(gate.parse_meetings(xml), 3)

    def test_failed_returncode_is_an_error(self):
        xml = "<response><returncode>FAILED</returncode></response>"
        with self.assertRaises(gate.GateError):
            gate.parse_meetings(xml)

    def test_missing_returncode_is_an_error(self):
        with self.assertRaises(gate.GateError):
            gate.parse_meetings("<response/>")

    def test_invalid_xml_is_an_error(self):
        with self.assertRaises(gate.GateError):
            gate.parse_meetings("<response>")


class MeetingsRequestTest(unittest.TestCase):
    def test_request_uses_get_meetings_checksum_and_parses_response(self):
        xml = """
        <response>
          <returncode>SUCCESS</returncode>
          <meetings><meeting><meetingID>class-a</meetingID></meeting></meetings>
        </response>
        """
        with mock.patch.object(
            gate.urllib.request, "urlopen", return_value=FakeResponse(xml)
        ) as urlopen:
            self.assertEqual(
                gate.get_meetings("https://bbb.example/", "s3cret"), 1
            )

        request = urlopen.call_args.args[0]
        self.assertEqual(
            request.full_url,
            "https://bbb.example/bigbluebutton/api/getMeetings"
            "?checksum=b69fea52f706633b55074bc375a8ddb913e28cfa",
        )
        self.assertEqual(urlopen.call_args.kwargs["timeout"], gate.API_TIMEOUT)

    def test_request_failure_is_an_error(self):
        with mock.patch.object(
            gate.urllib.request,
            "urlopen",
            side_effect=gate.urllib.error.URLError("down"),
        ):
            with self.assertRaises(gate.GateError):
                gate.get_meetings("https://bbb.example", "s3cret")


class PropertiesTest(unittest.TestCase):
    def test_override_wins_and_fallback_fills_missing_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            override = Path(tmp) / "override.properties"
            packaged = Path(tmp) / "packaged.properties"
            override.write_text(
                "securitySalt=override-secret\n", encoding="utf-8"
            )
            packaged.write_text(
                "securitySalt=packaged-secret\n"
                "bigbluebutton.web.serverURL=https://bbb.example\n",
                encoding="utf-8",
            )

            values = gate.read_properties([str(override), str(packaged)])

            self.assertEqual(values["securitySalt"], "override-secret")
            self.assertEqual(
                values["bigbluebutton.web.serverURL"], "https://bbb.example"
            )

    def test_empty_override_value_falls_back(self):
        with tempfile.TemporaryDirectory() as tmp:
            override = Path(tmp) / "override.properties"
            packaged = Path(tmp) / "packaged.properties"
            override.write_text("securitySalt=\n", encoding="utf-8")
            packaged.write_text("securitySalt=packaged-secret\n", encoding="utf-8")

            values = gate.read_properties([str(override), str(packaged)])

            self.assertEqual(values["securitySalt"], "packaged-secret")

    def test_missing_salt_is_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bbb-web.properties"
            path.write_text(
                "bigbluebutton.web.serverURL=https://bbb.example\n",
                encoding="utf-8",
            )

            with self.assertRaises(gate.GateError):
                gate.load_config([str(path)])

    def test_missing_server_url_is_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bbb-web.properties"
            path.write_text("securitySalt=secret\n", encoding="utf-8")

            with self.assertRaises(gate.GateError):
                gate.load_config([str(path)])

    def test_no_properties_file_is_an_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(gate.GateError):
                gate.load_config([str(Path(tmp) / "missing.properties")])


class DecisionTest(unittest.TestCase):
    def test_starts_only_when_no_meeting_and_worker_is_down(self):
        for state in ("inactive", "failed"):
            self.assertEqual(gate.decide_action(0, state), "start")
        for state in ("active", "activating", "deactivating", "unknown"):
            self.assertEqual(gate.decide_action(0, state), "none")

    def test_stops_when_any_meeting_is_active(self):
        for state in ("active", "activating"):
            self.assertEqual(gate.decide_action(1, state), "stop")
            self.assertEqual(gate.decide_action(99, state), "stop")
        for state in ("inactive", "failed", "deactivating", "unknown"):
            self.assertEqual(gate.decide_action(1, state), "none")


class SystemctlTest(unittest.TestCase):
    def test_unit_state_timeout_is_an_error(self):
        with mock.patch.object(
            gate.subprocess,
            "run",
            side_effect=gate.subprocess.TimeoutExpired("systemctl", 10),
        ):
            with self.assertRaises(gate.GateError):
                gate.unit_state("unit")

    def test_run_systemctl_timeout_is_an_error(self):
        with mock.patch.object(
            gate.subprocess,
            "run",
            side_effect=gate.subprocess.TimeoutExpired("systemctl", 10),
        ):
            with self.assertRaises(gate.GateError):
                gate.run_systemctl("stop", "unit")


    def test_unit_state_oserror_is_an_error(self):
        with mock.patch.object(
            gate.subprocess,
            "run",
            side_effect=OSError("boom"),
        ):
            with self.assertRaises(gate.GateError):
                gate.unit_state("unit")

    def test_run_systemctl_oserror_is_an_error(self):
        with mock.patch.object(
            gate.subprocess,
            "run",
            side_effect=OSError("boom"),
        ):
            with self.assertRaises(gate.GateError):
                gate.run_systemctl("stop", "unit")


class MainTest(unittest.TestCase):
    def run_main(self, **patches):
        with mock.patch.multiple(gate, **patches):
            return gate.main()
    def test_zero_meetings_starts_inactive_worker(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(return_value=("https://bbb.example", "secret")),
            get_meetings=mock.Mock(return_value=0),
            unit_state=mock.Mock(return_value="inactive"),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 0)
        run.assert_called_once_with("start", gate.PROCESS_UNIT)

    def test_meeting_stops_active_worker(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(return_value=("https://bbb.example", "secret")),
            get_meetings=mock.Mock(return_value=1),
            unit_state=mock.Mock(return_value="active"),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 0)
        run.assert_called_once_with("stop", gate.PROCESS_UNIT)

    def test_running_worker_with_zero_meetings_is_not_restarted(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(return_value=("https://bbb.example", "secret")),
            get_meetings=mock.Mock(return_value=0),
            unit_state=mock.Mock(return_value="active"),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 0)
        run.assert_not_called()

    def test_get_meetings_failure_stops_worker_and_fails(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(return_value=("https://bbb.example", "secret")),
            get_meetings=mock.Mock(side_effect=gate.GateError("api down")),
            unit_state=mock.Mock(return_value="active"),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 1)
        run.assert_called_once_with("stop", gate.PROCESS_UNIT)

    def test_config_failure_stops_worker_and_fails(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(side_effect=gate.GateError("no salt")),
            get_meetings=mock.Mock(return_value=0),
            unit_state=mock.Mock(return_value="active"),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 1)
        run.assert_called_once_with("stop", gate.PROCESS_UNIT)

    def test_failure_when_worker_is_inactive_does_not_start(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(return_value=("https://bbb.example", "secret")),
            get_meetings=mock.Mock(side_effect=gate.GateError("api down")),
            unit_state=mock.Mock(return_value="inactive"),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 1)
        run.assert_called_once_with("stop", gate.PROCESS_UNIT)

    def test_unit_state_failure_still_returns_nonzero(self):
        run = mock.Mock()
        result = self.run_main(
            load_config=mock.Mock(return_value=("https://bbb.example", "secret")),
            get_meetings=mock.Mock(return_value=0),
            unit_state=mock.Mock(side_effect=gate.GateError("systemd down")),
            run_systemctl=run,
            log=mock.Mock(),
        )

        self.assertEqual(result, 1)
        run.assert_called_once_with("stop", gate.PROCESS_UNIT)


if __name__ == "__main__":
    unittest.main()
