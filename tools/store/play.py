#!/usr/bin/env python3
# Google Play Developer API helper (service account, token mode). Reads ~/projects/google-play-service-account.json
# itself; never prints the key or the token. RS256 JWT signed with openssl (the key goes to openssl through a 0600 temp file).
# usage: play.py check            -> read-only: open an edit, list tracks and their releases, delete the edit
#        play.py call METHOD PATH [json]
import sys, os, json, time, base64, subprocess, tempfile, urllib.request, urllib.error, urllib.parse
PKG = 'io.github.trix69.violintoolkit'
API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PKG

def b64(b): return base64.urlsafe_b64encode(b).rstrip(b'=')

def token():
    sa = json.load(open(os.path.expanduser('~/projects/google-play-service-account.json')))
    now = int(time.time())
    msg = b64(json.dumps({'alg': 'RS256', 'typ': 'JWT'}).encode()) + b'.' + b64(json.dumps({
        'iss': sa['client_email'], 'scope': 'https://www.googleapis.com/auth/androidpublisher', 'aud': sa['token_uri'], 'iat': now, 'exp': now + 3000}).encode())
    fd, kp = tempfile.mkstemp(); os.chmod(kp, 0o600)
    try:
        with os.fdopen(fd, 'w') as f: f.write(sa['private_key'])
        sig = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', kp], input=msg, capture_output=True, check=True).stdout
    finally:
        os.remove(kp)
    jwt = (msg + b'.' + b64(sig)).decode()
    body = urllib.parse.urlencode({'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': jwt}).encode()
    with urllib.request.urlopen(urllib.request.Request(sa['token_uri'], data=body), timeout=30) as r:
        return json.load(r)['access_token']

_tok = None
def call(method, path, body=None, raw=None, ctype='application/json', base=API):
    global _tok
    _tok = _tok or token()
    url = path if path.startswith('http') else base + path
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(url, data=data, method=method, headers={'Authorization': 'Bearer ' + _tok, 'Content-Type': ctype})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            t = r.read(); return r.status, (json.loads(t) if t else {})
    except urllib.error.HTTPError as ex:
        t = ex.read()
        try: return ex.code, json.loads(t)
        except Exception: return ex.code, {'raw': t[:300].decode('utf-8', 'replace')}

if __name__ == '__main__':
    if sys.argv[1] == 'check':
        st, e = call('POST', '/edits', {})
        print('open edit:', st, e.get('error', {}).get('message', '') if st != 200 else 'ok')
        if st != 200: sys.exit(1)
        eid = e['id']
        st, t = call('GET', '/edits/%s/tracks' % eid)
        print('tracks:', st)
        for tr in t.get('tracks', []):
            print(' ', tr['track'], [(r.get('name'), r.get('status'), r.get('versionCodes')) for r in tr.get('releases', [])])
        st, _ = call('DELETE', '/edits/%s' % eid)
        print('edit discarded:', st)
    else:
        st, out = call(sys.argv[1], sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else None)
        print(st); print(json.dumps(out, indent=1, ensure_ascii=False)[:4000])
