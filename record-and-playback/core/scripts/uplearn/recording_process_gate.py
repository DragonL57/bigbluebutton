#!/usr/bin/env python3
"""Start and stop the BBB process worker based on live meeting activity.

The gate runs from a systemd timer. It asks bbb-web for the current meeting
list and stops the process worker while any meeting is active. When the list is
empty it starts the worker again. This is intentionally a job-boundary gate:
the worker is stopped gracefully, so the recording it is currently processing
finishes before the worker exits.

Only the Python standard library is used because this runs from the packaged
BigBlueButton recording environment.
"""

from __future__ import annotations

import hashlib
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Sequence

PROCESS_UNIT = "uplearn-bbb-process-worker.service"
SYSTEMCTL = "systemctl"
API_TIMEOUT = 10.0
PROPERTY_PATHS = (
    "/etc/bigbluebutton/bbb-web.properties",
    "/usr/share/bbb-web/WEB-INF/classes/bigbluebutton.properties",
)


class GateError(RuntimeError):
    """A condition that makes it unsafe to start the process worker."""


def log(message: str) -> None:
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    print(f"{stamp} {message}", flush=True)


def read_properties(paths: Iterable[str]) -> dict[str, str]:
    """Read Java properties files in order, with the first non-empty value winning."""
    values: dict[str, str] = {}
    found = False

    for raw_path in paths:
        path = Path(raw_path)
        if not path.is_file():
            continue
        found = True
        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError as exc:
            raise GateError(f"cannot read {path}: {exc}") from exc

        for line in lines:
            line = line.strip()
            if not line or line.startswith(("#", "!")):
                continue
            if "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip()
            # The first file is the override. Only fill a missing or empty
            # value from the packaged fallback.
            if key and not values.get(key):
                values[key] = value

    if not found:
        raise GateError("no bbb-web properties file found")
    return values


def load_config(paths: Sequence[str]) -> tuple[str, str]:
    props = read_properties(paths)
    secret = props.get("securitySalt", "").strip()
    server_url = props.get("bigbluebutton.web.serverURL", "").strip()

    if not secret:
        raise GateError("securitySalt is missing or empty")
    if not server_url:
        raise GateError("bigbluebutton.web.serverURL is missing or empty")
    return server_url, secret


def parse_meetings(xml_data: bytes | str) -> int:
    try:
        root = ET.fromstring(xml_data)
    except ET.ParseError as exc:
        raise GateError("getMeetings returned invalid XML") from exc

    returncode = root.findtext("returncode")
    if returncode != "SUCCESS":
        raise GateError(f"getMeetings returned {returncode!r}")

    return len(root.findall(".//meeting"))


def get_meetings(server_url: str, secret: str) -> int:
    checksum = hashlib.sha1(("getMeetings" + secret).encode("utf-8")).hexdigest()
    query = urllib.parse.urlencode({"checksum": checksum})
    url = f"{server_url.rstrip('/')}/bigbluebutton/api/getMeetings?{query}"
    request = urllib.request.Request(
        url, headers={"User-Agent": "uplearn-recording-gate/1"}
    )

    try:
        with urllib.request.urlopen(request, timeout=API_TIMEOUT) as response:
            body = response.read()
    except (OSError, urllib.error.URLError) as exc:
        raise GateError(f"getMeetings request failed: {exc}") from exc

    return parse_meetings(body)


def unit_state(unit: str) -> str:
    try:
        result = subprocess.run(
            [SYSTEMCTL, "show", "--no-pager", "-p", "ActiveState", "--value", unit],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise GateError(f"systemctl show {unit} timed out") from exc
    except OSError as exc:
        raise GateError(f"systemctl show {unit} failed: {exc}") from exc

    state = result.stdout.strip()
    if result.returncode != 0 or not state:
        raise GateError(
            f"cannot read {unit} state: {result.stderr.strip() or 'no output'}"
        )
    return state

def decide_action(active_meetings: int, state: str) -> str:
    if active_meetings == 0:
        if state in ("inactive", "failed"):
            return "start"
        return "none"

    if state in ("active", "activating"):
        return "stop"
    return "none"


def run_systemctl(action: str, unit: str) -> None:
    try:
        result = subprocess.run(
            [SYSTEMCTL, action, "--no-block", unit],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise GateError(f"systemctl {action} {unit} timed out") from exc
    except OSError as exc:
        raise GateError(f"systemctl {action} {unit} failed: {exc}") from exc

    if result.returncode != 0:
        raise GateError(
            f"systemctl {action} {unit} failed: "
            f"{result.stderr.strip() or 'no output'}"
        )

def stop_worker() -> None:
    try:
        run_systemctl("stop", PROCESS_UNIT)
        log(f"stop requested unit={PROCESS_UNIT}")
    except GateError as exc:
        log(f"stop request failed: {exc}")

def main() -> int:
    try:
        server_url, secret = load_config(PROPERTY_PATHS)
        active_meetings = get_meetings(server_url, secret)
        state = unit_state(PROCESS_UNIT)
        action = decide_action(active_meetings, state)

        log(
            f"meetings={active_meetings} state={state} "
            f"unit={PROCESS_UNIT} action={action}"
        )

        if action == "start":
            run_systemctl("start", PROCESS_UNIT)
        elif action == "stop":
            run_systemctl("stop", PROCESS_UNIT)
        return 0
    except Exception as exc:  # fail closed: assume a class is running
        log(f"gate error: {exc}")
        stop_worker()
        return 1


if __name__ == "__main__":
    sys.exit(main())
