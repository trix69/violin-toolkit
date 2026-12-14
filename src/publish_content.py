"""Publish a content update (text replacements, the built-in tune list) without a new app version (Trix, 2026-12-12).

    python3 src/publish_content.py

On main, after editing src/content/copy-overrides.json (tools/wording.py; 1.63+ apps), src/content/text.json and/or the built-in tunes (MIDI_DEMOS, SCORE_CREDITS, src/midi/ in build.py),
or the privacy policy (Trix, 2026-12-14): docs/privacy.html + src/PP_VERSION (its new date) + the in-app summary as a wording
override of vt.settings.violintoolkithasno.para.text (en and zh). The date goes into content.json and version.json "pp":
1.64+ apps ask again from the launch that brings the new summary; older apps ask at their next version check;
builds (which gives the content its new number in src/content/stamp.json), then writes content.json into the repo root and
sets only "content" in the root version.json. index.html, sw.js, the app version and build stamp stay as they are, so no
one is offered an app update; apps with the automatic check on fetch the new content and use it from their next launch.
src/midi/ is served from the repo itself, so new tune files only need committing. Then commit and push main yourself.
Nothing is pushed here.
"""
import json, os, shutil, subprocess, sys

SRC = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = os.path.dirname(SRC.rstrip('/')) + '/'

subprocess.check_call([sys.executable, SRC + 'build.py'])
pack = json.load(open(ROOT + 'dist/content.json', encoding='utf-8'))
vj = json.load(open(ROOT + 'version.json'))
if vj.get('content') == pack['v']:
    print('content unchanged:', pack['v'])
    sys.exit(0)
shutil.copy(ROOT + 'dist/content.json', ROOT + 'content.json')
vj['content'] = pack['v']
if pack.get('pp') and pack['pp'] > vj.get('pp', ''):
    vj['pp'] = pack['pp']   # older apps notice a new policy through version.json at their version check
    print('privacy policy', vj['pp'], '(docs/privacy.html is published by the same push)')
json.dump(vj, open(ROOT + 'version.json', 'w'))
print('content', pack['v'], 'for apps', pack['app'], 'and later:', len(pack['tunes']), 'tunes,',
      len(pack['text']['en']), 'English and', len(pack['text']['zh']), 'Chinese replacements,',
      len(pack.get('copy', {}).get('en', {})), 'English and', len(pack.get('copy', {}).get('zh', {})), 'Chinese wording overrides')
print('next: git add content.json version.json src/content src/midi src/PP_VERSION docs/privacy.html docs/privacy-version.json && commit && push main')
