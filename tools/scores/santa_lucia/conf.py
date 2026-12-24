# Teodoro Cottrau, Santa Lucia (Barcarola napoletana), from the edition Naples: T. Cottrau, ca.1872, plate 16182
# (IMSLP #318686, scan, public domain); built by ../mendelssohn/build.py. Violin = the Canto line as printed; piano =
# the left hand (bass note + the two chords of each bar, the chords played an octave up as the 8a lines show; the
# right hand, which doubles the voice, left out). Read bar by bar from the scan (Trix's upload), 2026-12-25.
# Played twice (all verses share the music); the edition's 6-bar piano ending is left out, the song ends on bar 32.
NAMES = ['Violin', 'Piano']
PROG = [41, 1]
CLEF = [('G', 2), ('F', 4)]
KEY = lambda b: -2; MODE = 'major'
TIME = (3, 8)
TEMPO = {1: ('Barcarola', 69)}   # dotted crotchet 46 (was 54; Trix: too fast)
FWD = {1}; BWD = {32}; LAST = 32
TITLE = 'Santa Lucia'; COMPOSER = 'Teodoro Cottrau'; EXTRA_CREATORS = []
RIGHTS = 'Public domain (Naples: T. Cottrau, ca.1872, IMSLP #318686); transcribed by Violin Toolkit 2026, CC0 1.0'
MARKS = [(1, 17, 0, 'dyn', 'f'), (1, 21, 0, 'dyn', 'p'), (1, 25, 0, 'dyn', 'f'), (1, 29, 0, 'dyn', 'p')]
