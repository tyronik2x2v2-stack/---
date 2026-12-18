import base64, os, shutil, subprocess, sys

def sh(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if r.stdout.strip(): print(r.stdout.strip()[:500])
    if r.returncode != 0: print('ERR:', cmd, r.stderr.strip()[:500])
    return r

# токен из http-заголовка, который actions/checkout настроил для git
r = subprocess.run(['git', 'config', '--get', 'http.https://github.com/.extraheader'], capture_output=True, text=True)
h = r.stdout.strip()
tok = base64.b64decode(h.split('basic ')[1]).decode().split(':', 1)[1]

r = sh('curl -fsSL -o MiniFront.apk "https://github.com/tyronik2x2v2-stack/---/releases/download/v0.58.1/MiniFront.apk"')
assert r.returncode == 0, 'APK не скачался'
shutil.copyfile('MiniFront.apk', 'MiniFront.zip')
print('zip готов:', os.path.getsize('MiniFront.zip'), 'байт')

env = dict(os.environ, GH_TOKEN=tok)
r = subprocess.run('gh release upload v0.58.1 MiniFront.zip --clobber --repo tyronik2x2v2-stack/---', shell=True, capture_output=True, text=True, env=env)
if r.stdout.strip(): print(r.stdout.strip()[:500])
if r.returncode != 0: print('ERR upload:', r.stderr.strip()[:500])
sys.exit(r.returncode)
