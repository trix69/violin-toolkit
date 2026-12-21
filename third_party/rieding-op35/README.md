# Oskar Rieding, Concerto in B minor, Op. 35 — source files

The Mutopia Project's edition no. 1781, exactly as downloaded on 2026-12-22 from
https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1781 (files unchanged):

| Folder | From | SHA-256 of the zip |
|---|---|---|
| `ly/` | `rieding_opus_35-lys.zip` (LilyPond 2.14.2 source) | `e94aa6adf6a956d924612f524124829f80e8c5951d09e3b9b915ae6d2ce3ba3a` |
| `midi/` | `rieding_opus_35-mids.zip` (the edition's own MIDI) | `8a6965f526e743c59b8f720625f8711ad25f6e4de0e81ffbb254058827c4dd4e` |
| `pdf/` | `rieding_opus_35-a4-pdfs.zip` (A4 violin part and score) | `53c8a4593378b23d57786633d6869c2dfa52e1227296d8a4d7d806848db63c39` |

In the MIDI and PDF files, no suffix is the 1st movement, `-1` the 2nd and `-2` the 3rd.

## Credit and licence

- **Music:** Oskar Rieding (1840–1916), Concerto in B minor, Op. 35 (public domain).
- **Source printed edition:** Leipzig: Bosworth & Co., 1909, plate B. & Co. 13331 (public domain; this is the original
  1909 print, not a modern Bosworth edition). Mutopia's typesetter worked from the public-domain scan at IMSLP
  (IMSLP52908).
- **Edition:** typeset in LilyPond by Michael Fischer v. Mollard for the Mutopia Project, 2011 (reference
  Mutopia-2011/09/11-1781).
- **Licence:** Creative Commons Attribution 3.0 Unported, https://creativecommons.org/licenses/by/3.0/ .

## What Violin Toolkit made from them

`src/midi/rieding35.mxl`, `rieding35_2.mxl` and `rieding35_3.mxl`: the three movements, violin and piano, converted
to MusicXML by Violin Toolkit with `tools/scores/ly2xml.py` (2026-12-22; steps in `tools/scores/README.md`). Changes
from the edition: a playback tempo added (crotchet = 108, dotted crotchet = 44, crotchet = 108); the piano's
cross-staff notes stay in the hand that the source writes them in. These MusicXML files are shared under the same
CC BY 3.0 licence, with this credit.

Checked against the edition's MIDI, note for note (pitch and time): violin 355 / 178 / 728 notes, all equal; piano
equal except for the 3rd movement's written-out tremolos (bars 1–3 and 90–91), which the MIDI plays as held notes, and
45 notes that the source moves to the other hand's staff (same sound). Bowing marks 1 / 4 / 7, as in the source.
