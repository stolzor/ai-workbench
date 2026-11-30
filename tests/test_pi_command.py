import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


SOURCE = Path(__file__).resolve().parents[1]


class PiCommandTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="pi command '")
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.repo = self.base / "checkout ' space"
        (self.repo / "bin").mkdir(parents=True)
        for name in ("install-pi-command", "setup-pi"):
            shutil.copy2(SOURCE / "bin" / name, self.repo / "bin" / name)
        self.home = self.base / "home ' space"
        self.home.mkdir()
        self.fake = self.base / "fake"
        self.fake.mkdir()
        self.script("uname", "printf '%s\\n' \"${TEST_OS:-Linux}\"")
        self.script("date", "printf 20260101000000")
        self.env = dict(os.environ, HOME=str(self.home), SHELL="/bin/bash",
                        PATH=f"{self.fake}:/usr/bin:/bin", TEST_OS="Linux")
        self.env.pop("ZDOTDIR", None)
        self.target = self.home / ".local/bin/pi"

    def script(self, name, body):
        path = self.fake / name
        path.write_text("#!/bin/sh\n" + body + "\n")
        path.chmod(0o755)

    def run_install(self, **updates):
        return subprocess.run(["/bin/sh", str(self.repo / "bin/install-pi-command")],
                              env=dict(self.env, **updates), text=True, capture_output=True)

    def test_clean_repeat_and_path(self):
        rc = self.home / ".bashrc"
        rc.write_text('# PATH="ignored"\nfalse # never source this\n')
        self.assertEqual(self.run_install().returncode, 0)
        original = self.target.stat()
        content = rc.read_text()
        self.assertEqual(self.run_install().returncode, 0)
        self.assertEqual(self.target.stat().st_mtime_ns, original.st_mtime_ns)
        self.assertEqual(rc.read_text(), content)
        self.assertEqual(len(list(self.target.parent.glob("pi.bak.*"))), 0)
        # Evaluate only our generated export, never an arbitrary user config.
        export = next(line for line in content.splitlines() if line.startswith("export PATH="))
        result = subprocess.run(["/bin/sh", "-c", export + '; printf %s "$PATH"'],
                                env=self.env, capture_output=True, text=True)
        self.assertEqual(result.stdout.split(":" )[0], str(self.target.parent))

    def test_launcher_preserves_arguments_and_cwd(self):
        stub = self.repo / "bin/pi"
        stub.write_text('#!/bin/sh\npwd\nprintf "<%s>\\n" "$@"\n')
        stub.chmod(0o755)
        self.assertEqual(self.run_install().returncode, 0)
        result = subprocess.run([str(self.target), "a b", "it's", "", "*"], cwd=self.base,
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, f"{self.base.resolve()}\n<a b>\n<it's>\n<>\n<*>\n")

    def test_backups_and_collisions(self):
        self.target.parent.mkdir(parents=True)
        self.target.write_text("old executable")
        self.target.chmod(0o755)
        backup = self.target.with_name("pi.bak.20260101000000")
        backup.write_text("existing backup")
        backup.with_name(backup.name + ".1").symlink_to("missing")
        self.assertEqual(self.run_install().returncode, 0)
        self.assertEqual(backup.read_text(), "existing backup")
        self.assertEqual(backup.with_name(backup.name + ".2").read_text(), "old executable")
        self.target.unlink()
        self.target.symlink_to("missing-target")
        self.assertEqual(self.run_install().returncode, 0)
        preserved = backup.with_name(backup.name + ".3")
        self.assertTrue(preserved.is_symlink())
        self.assertEqual(os.readlink(preserved), "missing-target")

    def test_moved_checkout_preserves_previous_launcher(self):
        self.assertEqual(self.run_install().returncode, 0)
        previous = self.target.read_text()
        moved = self.base / "moved checkout"
        self.repo.rename(moved)
        self.repo = moved
        self.assertEqual(self.run_install().returncode, 0)
        self.assertNotEqual(self.target.read_text(), previous)
        self.assertEqual(next(self.target.parent.glob("pi.bak.*")).read_text(), previous)

    def test_zsh_zdotdir(self):
        zdot = self.base / "zsh ' configs"
        self.assertEqual(self.run_install(SHELL="/bin/zsh", ZDOTDIR=str(zdot)).returncode, 0)
        self.assertTrue((zdot / ".zshrc").is_file())
        self.assertFalse((self.home / ".zshrc").exists())

    def test_darwin_bash_profile_selection(self):
        for existing, expected in (([], ".bash_profile"), ([".profile"], ".profile"),
                                   ([".bash_login", ".profile"], ".bash_login"),
                                   ([".bash_profile", ".bash_login"], ".bash_profile")):
            with self.subTest(existing=existing):
                for name in (".bash_profile", ".bash_login", ".profile"):
                    (self.home / name).unlink(missing_ok=True)
                for name in existing:
                    (self.home / name).touch()
                self.assertEqual(self.run_install(TEST_OS="Darwin").returncode, 0)
                self.assertIn("ai-workbench pi command PATH", (self.home / expected).read_text())

    def test_unsupported_shell(self):
        result = self.run_install(SHELL="/bin/fish")
        self.assertEqual(result.returncode, 0)
        self.assertTrue(self.target.is_file())
        self.assertIn("not configured automatically", result.stdout)
        self.assertIn("export PATH=", result.stdout)
        self.assertEqual(sorted(p.name for p in self.home.iterdir()), [".local"])

    def test_empty_home_no_modifications(self):
        result = self.run_install(HOME="")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("HOME must be nonempty", result.stderr)
        self.assertEqual(list(self.home.iterdir()), [])

    def test_setup_installs_only_after_successful_dependencies(self):
        (self.repo / "pi").mkdir()
        self.script("mise", 'if [ "$1" = config ]; then echo 22.19.0; else exit "${NPM_STATUS:-0}"; fi')
        command = ["/bin/sh", str(self.repo / "bin/setup-pi")]
        failed = subprocess.run(command, env=dict(self.env, NPM_STATUS="1"), capture_output=True)
        self.assertNotEqual(failed.returncode, 0)
        self.assertFalse(self.target.exists())
        passed = subprocess.run(command, env=self.env, capture_output=True)
        self.assertEqual(passed.returncode, 0, passed.stderr)
        self.assertTrue(self.target.exists())


if __name__ == "__main__":
    unittest.main()
