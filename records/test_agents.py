"""Exercise the CLI with isolated stand-ins for providers and the Sidebar owner."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[1] / "bin" / "hstack"
PROJECT = "2afd4d72-ca3f-49a9-8502-6977688e210f"
GRANT = "b" * 32
LAUNCH = "c" * 32


class AgentCommands(unittest.TestCase):
    def setUp(self):
        base = tempfile.TemporaryDirectory()
        self.addCleanup(base.cleanup)
        self.base = Path(base.name).resolve()
        self.request = self.base / "request.md"
        self.request.write_text("# Check the bread order\nOnly read the approved fixture.\n")
        self.report = self.base / "review notes.md"
        self.bin = self.base / "bin"
        self.bin.mkdir()
        self.owner = self.base / "owner"
        self.owner.mkdir()
        self.output = self.base / "capture.json"
        self.env = dict(
            HOME=str(self.base),
            CODEX_HOME=str(self.base),
            PATH=os.pathsep.join((str(self.bin), os.defpath)),
            PYTHONDONTWRITEBYTECODE="1",
            FIXTURE_CAPTURE=str(self.output),
            FIXTURE_REPORT=str(self.report),
        )
        (self.base / "models_cache.json").write_text(json.dumps({"models": [
            {"slug": "gpt-6.10-sol"}, {"slug": "gpt-6.9-sol"}, {"slug": "gpt-99-astra"},
        ]}))
        for provider in ("claude", "codex"):
            entry = self.bin / provider
            entry.write_text(f"#!{sys.executable}\n" + """import json, os, sys
from pathlib import Path
Path(os.environ["FIXTURE_CAPTURE"]).write_text(json.dumps(sys.argv[1:]))
Path(os.environ["FIXTURE_REPORT"]).write_text("Checked the fixture.\\n\\ndone\\n")
""")
            entry.chmod(0o700)

    def call(self, *args, code=0):
        proc = subprocess.run(
            [sys.executable, str(CLI), "agent", *args],
            text=True, capture_output=True, cwd=self.base, env=self.env, timeout=15,
        )
        self.assertEqual(proc.returncode, code, proc.stdout + proc.stderr)
        self.assertNotIn("Traceback", proc.stderr)
        return proc

    def run_agent(self, *args, family="sol", effort="high", code=0):
        return self.call(
            "run", "--family", family, "--effort", effort, "--role", "Gathering",
            "--assignment", "Check bread order", "--request", str(self.request),
            "--report", str(self.report), *args, code=code,
        )

    def install_fixture_owner(self):
        self.env.update(HSTACK_OWNER=str(self.owner), HC_TERMINAL_ID="t14")
        (self.owner / "client.py").write_text("""import json, os
from pathlib import Path

def submit(owner, request, **payload):
    capture = Path(os.environ["FIXTURE_CAPTURE"])
    calls = json.loads(capture.read_text()) if capture.exists() else []
    capture.write_text(json.dumps(calls + [{"id": request, **payload}]))
    if os.environ.get("FIXTURE_REPLY") == "old":
        if payload.get("version", 1) == 1:
            Path(os.environ["FIXTURE_REPORT"]).write_text("Unexpected legacy launch.")
            return {"ok": True, "worker": "t45"}
        return {"ok": False}
    if os.environ.get("FIXTURE_REPLY") == "denied":
        raise PermissionError()
    if os.environ.get("FIXTURE_REPLY") == "lost":
        raise TimeoutError()
    return {"ok": True, "worker": os.environ.get("FIXTURE_WORKER", "t45")}
""")

    def binding(self):
        return ("--checkout", "checkout-bread", "--project", PROJECT, "--task", "bread", "--grant", GRANT)

    def accept_worker(self, worker, *args, code=0):
        return self.call("accept", worker, "--launch", LAUNCH, "--report", str(self.report), *args, code=code)

    def test_local_alphanumeric_lead_and_worker(self):
        self.install_fixture_owner()
        self.env.update(HC_TERMINAL_ID="t3s", FIXTURE_WORKER="ta0")
        launch = json.loads(self.run_agent(*self.binding()).stdout)
        self.assertEqual(launch["worker"], "ta0")
        self.report.write_text("Reviewed.\n\ndone\n")
        self.accept_worker("ta0")
        start, stop = json.loads(self.output.read_text())
        self.assertEqual((start["lead"], stop["lead"], stop["worker"]), ("t3s", "t3s", "ta0"))

    def test_missing_or_invalid_lead_never_dispatches(self):
        self.install_fixture_owner()
        self.env["HERDR_ENV"] = "1"
        del self.env["HC_TERMINAL_ID"]
        self.assertIn("--no-daemon", self.run_agent(*self.binding(), code=1).stderr)
        for address in ("remote/t3s", "t", "tA", "t1-2", "t1\n"):
            self.env["HC_TERMINAL_ID"] = address
            self.run_agent(*self.binding(), code=1)
        self.assertFalse(self.output.exists())

    def test_dry_run_resolves_family_without_launch_or_report_write(self):
        plan = json.loads(self.run_agent("--dry-run").stdout)
        self.assertEqual((plan["mode"], plan["provider"], plan["model"], plan["effort"]),
                         ("headless", "codex", "gpt-6.10-sol", "high"))
        self.assertFalse(self.output.exists())
        self.assertFalse(self.report.exists())
        self.assertIn("no available Codex model",
                      self.run_agent("--dry-run", family="terra", code=1).stderr)
        self.run_agent("--dry-run", "--provider", "claude", code=2)

    def test_claude_explicit_evaluation_uses_headless_safe_defaults_inside_herdr(self):
        self.install_fixture_owner()
        self.run_agent("--eval", family="sonnet", effort="xhigh")
        argv = json.loads(self.output.read_text())
        self.assertEqual(argv[:5], ["-p", "--model", "sonnet", "--effort", "xhigh"])
        self.assertIn("--safe-mode", argv)
        self.assertNotIn("bypassPermissions", argv)
        self.assertIn(str(self.request), argv[-1])
        self.assertIn(str(self.report), argv[-1])
        self.assertTrue(self.report.read_text().endswith("done\n"))

    def test_codex_headless_preserves_model_and_effort(self):
        self.run_agent(effort="xhigh")
        argv = json.loads(self.output.read_text())
        self.assertEqual(argv[:5], ["exec", "-m", "gpt-6.10-sol", "-c", "model_reasoning_effort=xhigh"])
        self.assertEqual(argv[argv.index("--sandbox") + 1], "workspace-write")
        self.assertIn("--json", argv)
        self.assertFalse(any("dangerously" in arg for arg in argv))

    def test_unbound_onboarding_requires_terminal_then_explicit_claim(self):
        self.install_fixture_owner()
        self.env.update(HERDR_ENV="1", HSTACK_RECORDS=str(self.base / "store"))
        del self.env["HC_TERMINAL_ID"]
        project = self.base / "store/shop"
        task = project / "tasks/onboarding"
        seat = task / "research/handoff"
        seat.mkdir(parents=True)
        (project / "project.json").write_text(json.dumps({"id": PROJECT}))
        (task / "task.md").write_text("---\nstate: doing\nkind: onboarding\n---\n# Onboard\n")
        self.request = self.request.rename(seat / "request.md")
        self.report = seat / "report.md"
        workspace = task / "workspace.json"
        hint = "hstack task start shop onboarding --here"
        missing = self.run_agent(code=1).stderr
        self.assertIn("HC_TERMINAL_ID", missing)
        self.assertIn("--no-daemon", missing)
        self.assertIn(hint, missing)
        self.env["HC_TERMINAL_ID"] = "t3s"
        for flags in [(), ("--dry-run",), self.binding()]:
            failure = self.run_agent(*flags, code=1)
            self.assertIn(hint, failure.stderr)
            self.assertFalse(workspace.exists())
        pending = dict(role="lead", project=PROJECT, target="local", checkout="c1",
                       path=str(self.base), request=LAUNCH)
        workspace.write_text(json.dumps(dict(lead={}, checkouts=[], pending=pending)))
        failure = self.run_agent(code=1)
        self.assertIn("pending", failure.stderr)
        self.assertNotIn("--here", failure.stderr)
        self.assertFalse(self.output.exists())
        self.assertFalse(self.report.exists())

    def test_scoped_request_infers_grant_and_checks_close_before_issuance(self):
        self.install_fixture_owner()
        store = self.base / "records"
        self.env["HSTACK_RECORDS"] = str(store)
        project = store / "shop"
        task = project / "tasks/bread"
        seat = task / "impl/knead"
        seat.mkdir(parents=True)
        (project / "project.json").write_text(json.dumps({"id": PROJECT}))
        (task / "task.md").write_text("---\nstate: doing\n---\n# Bread\n")
        (task / "workspace.json").write_text(json.dumps({
            "lead": {"provider": "codex", "session": None},
            "checkouts": [{"project": PROJECT, "target": "local", "role": "lead",
                           "checkout": "checkout-bread", "path": str(self.base), "grant": GRANT}]
        }))
        self.request = self.request.rename(seat / "request.md")
        self.report = seat / "report.md"
        plan = json.loads(self.run_agent("--dry-run").stdout)
        self.assertEqual(plan["task"], "bread")
        self.assertNotIn(GRANT, json.dumps(plan))
        (task / "close.json").write_text("{}")
        self.run_agent(*self.binding(), code=1)
        self.assertFalse(self.output.exists())

    def test_managed_launch_sends_scope_and_routes_questions_to_lead(self):
        self.install_fixture_owner()
        dry = json.loads(self.run_agent(*self.binding(), "--dry-run").stdout)
        self.assertEqual(dry["mode"], "managed")
        self.assertNotIn(GRANT, json.dumps(dry))
        self.assertFalse(self.output.exists())

        result = json.loads(self.run_agent(*self.binding()).stdout)
        self.assertEqual((result["state"], result["worker"]), ("launched", "t45"))
        [call] = json.loads(self.output.read_text())
        self.assertEqual(call["id"], dry["request_id"])
        self.assertEqual({key: call[key] for key in (
            "op", "version", "lead", "checkout", "project", "task", "grant", "role", "assignment",
            "command", "model", "effort",
        )}, {
            "op": "launchWorker", "version": 2, "lead": "t14", "checkout": "checkout-bread",
            "project": PROJECT, "task": "bread", "grant": GRANT, "role": "Gathering",
            "assignment": "Check bread order", "command": "codex", "model": "gpt-6.10-sol",
            "effort": "high",
        })
        self.assertIn("verified by the launcher", call["prompt"])
        self.assertIn("one-time", call["prompt"])
        self.assertIn("Send decision questions to that lead", call["prompt"])
        self.assertIn("verified execution permission block", call["prompt"])
        self.assertIn("stay available for review", call["prompt"])
        self.assertIn(str(self.report), call["prompt"])
        self.assertNotIn(GRANT, call["prompt"])

    def test_legacy_owner_cannot_launch_a_worker_without_managed_fields(self):
        self.install_fixture_owner()
        self.env["FIXTURE_REPLY"] = "old"
        result = json.loads(self.run_agent(*self.binding(), code=1).stdout)
        self.assertEqual(result["state"], "uncertain")
        self.assertFalse(self.report.exists())
        [call] = json.loads(self.output.read_text())
        self.assertEqual(call["version"], 2)

    def test_owner_permission_error_preserves_uncertain_request(self):
        self.install_fixture_owner()
        self.env["FIXTURE_REPLY"] = "denied"
        reply = json.loads(self.run_agent(*self.binding(), code=1).stdout)
        self.assertEqual(reply["state"], "uncertain")
        self.assertIn("permission", reply["message"])
        [call] = json.loads(self.output.read_text())
        self.assertEqual(call["id"], reply["request_id"])
        self.assertFalse(self.report.exists())

    def test_lost_managed_reply_never_starts_a_headless_replacement(self):
        self.install_fixture_owner()
        self.env["FIXTURE_REPLY"] = "lost"
        first = json.loads(self.run_agent(*self.binding(), code=1).stdout)
        second = json.loads(self.run_agent(*self.binding(), code=1).stdout)
        self.assertEqual(first["state"], "uncertain")
        self.assertEqual(first["request_id"], second["request_id"])
        self.assertFalse(self.report.exists())
        calls = json.loads(self.output.read_text())
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0], calls[1])

    def test_accept_passes_only_the_intended_worker_to_owner_and_preserves_report(self):
        self.install_fixture_owner()
        self.report.write_text("Checked the fixture.\n\ndone-with-concerns. A live trial remains.\n")
        self.accept_worker("t45", "--dry-run")
        self.assertFalse(self.output.exists())
        before = self.report.read_bytes()
        result = json.loads(self.accept_worker("t45").stdout)
        self.assertEqual(result["state"], "accepted")
        [call] = json.loads(self.output.read_text())
        self.assertEqual(call, {"id": result["request_id"], "op": "acceptWorker", "lead": "t14",
                                "launch": LAUNCH, "worker": "t45"})
        self.assertEqual(self.report.read_bytes(), before)

    def test_refuses_invalid_or_unreviewable_inputs_before_side_effects(self):
        self.install_fixture_owner()
        self.assertIn("checkout", self.run_agent(code=1).stderr)
        self.accept_worker("t14", code=1)
        self.report.write_text("Waiting for lead.\n\nneeds-context: Awaiting a scope decision.\n")
        self.accept_worker("t45", code=1)
        self.run_agent(*self.binding(), code=1)
        self.report.unlink()
        self.report.symlink_to(self.request)
        self.run_agent(*self.binding(), code=1)
        self.report.unlink()
        self.request.unlink()
        self.request.symlink_to(self.base / "nonexistent")
        self.run_agent(*self.binding(), code=1)
        self.assertFalse(self.output.exists())

    def test_herdr_without_a_proven_lead_does_not_fall_back(self):
        self.env["HERDR_ENV"] = "1"
        refused = self.run_agent(code=1)
        self.assertIn("Herdr lead terminal", refused.stderr)
        self.assertFalse(self.output.exists())
        self.assertFalse(self.report.exists())
