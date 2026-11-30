"""Exercise wrappers without dependencies, credentials, or model calls."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]


class PiPortabilityTests(unittest.TestCase):
    def test_wrapper_preserves_workspace_and_arguments(self):
        with tempfile.TemporaryDirectory() as directory:
            workspace = Path(directory).resolve()
            mise = workspace / 'mise'
            mise.write_text(
                '#!/bin/sh\n'
                'if [ "$1" = config ]; then printf "26.12.0\\n"; exit; fi\n'
                'printf "cwd=%s\\n" "$PWD"\n'
                'printf "arg=%s\\n" "$@"\n'
            )
            mise.chmod(0o755)
            result = subprocess.run(
                [str(ROOT / 'bin/pi'), '--help', 'argument with spaces'],
                cwd=workspace, env={**os.environ, 'PATH': f'{workspace}:/usr/bin:/bin'},
                text=True, capture_output=True, check=True,
            )
            self.assertEqual(result.stdout.splitlines(), [
                f'cwd={workspace}', 'arg=exec', 'arg=node@26.12.0', 'arg=--',
                'arg=node', f'arg={ROOT}/pi/integration/launch.mjs',
                'arg=--help', 'arg=argument with spaces',
            ])


if __name__ == '__main__':
    unittest.main()
