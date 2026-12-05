#!/usr/bin/env python3
# App Store Connect API helper (token mode). Reads ~/projects/appstoreconnect.env (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH)
# itself; never prints the key or the token. ES256 JWT signed with openssl.
# usage: asc.py GET /v1/apps?filter[bundleId]=...   |   asc.py POST /v1/... '<json>'   |   asc.py PATCH /v1/... '<json>'
import sys, os, json, time, base64, subprocess, tempfile, urllib.request, urllib.error

def env():
    d = {}
    for line in open(os.path.expanduser('~/projects/appstoreconnect.env')):
        line = line.strip()
        if '=' in line and not line.startswith('#'):
            k, v = line.split('=', 1); d[k.strip()] = v.strip().strip('"').strip("'")
    return d

def b64(b): return base64.urlsafe_b64encode(b).rstrip(b'=')

def der_to_raw(der):   # ECDSA DER signature -> r||s (64 bytes)
    i = 2
    if der[1] & 0x80: i = 2 + (der[1] & 0x7f)
    assert der[i] == 2; lr = der[i + 1]; r = der[i + 2:i + 2 + lr]; i = i + 2 + lr
    assert der[i] == 2; ls = der[i + 1]; s = der[i + 2:i + 2 + ls]
    return r[-32:].rjust(32, b'\0') + s[-32:].rjust(32, b'\0')

def token():
    e = env(); now = int(time.time())
    h = b64(json.dumps({'alg': 'ES256', 'kid': e['ASC_KEY_ID'], 'typ': 'JWT'}).encode())
    p = b64(json.dumps({'iss': e['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'}).encode())
    msg = h + b'.' + p
    key = os.path.expanduser(e['ASC_KEY_PATH'])
    der = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', key], input=msg, capture_output=True, check=True).stdout
    return (msg + b'.' + b64(der_to_raw(der))).decode()

def call(method, path, body=None):
    url = path if path.startswith('http') else 'https://api.appstoreconnect.apple.com' + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            t = r.read(); return r.status, (json.loads(t) if t else {})
    except urllib.error.HTTPError as ex:
        t = ex.read(); return ex.code, (json.loads(t) if t else {})

if __name__ == '__main__':
    m, path = sys.argv[1], sys.argv[2]
    body = json.loads(sys.argv[3]) if len(sys.argv) > 3 else None
    st, out = call(m, path, body)
    print(st); print(json.dumps(out, indent=1, ensure_ascii=False)[:int(os.environ.get('ASC_MAX', '6000'))])
