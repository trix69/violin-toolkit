#!/bin/bash
# Xcode Cloud, after cloning: build the page from src/ and put it in the app (the bundled page is not in git).
# Needs only the Python that comes with Xcode (src/build.py uses the standard library).
set -euo pipefail
cd "$CI_PRIMARY_REPOSITORY_PATH"
python3 src/build.py
iOS/prepare_web.sh dist/standalone.html
