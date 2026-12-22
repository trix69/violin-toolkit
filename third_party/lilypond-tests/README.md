# LilyPond import test pieces

Test material for the LilyPond import (`src/ly.js`), used by `tools/test/lilypond.js`. These files are not
part of the app. Each piece is a file from the [Mutopia Project](https://www.mutopiaproject.org/), kept
exactly as downloaded (2026-12-22), with the MIDI file that Mutopia made from it using LilyPond in `midi/`.
The test converts each `.ly` file and compares it with that MIDI bar by bar: notes (onset and pitch), time and
key signatures, and bar count. See the test for the known differences (grace notes, unisons).

| File | Piece | Typeset by | Licence | Source |
|---|---|---|---|---|
| `anna-magdalena-114-115-116.ly` | Bach, Menuets BWV Anh. 114-116 | Stephane Moulun | Public Domain | [.ly](https://www.mutopiaproject.org/ftp/BachJS/BWVAnh114/anna-magdalena-114-115-116/anna-magdalena-114-115-116.ly) |
| `CanonInD.ly` | Pachelbel, Canon in D | Anonymous (from Jim Paterson, mfiles.co.uk) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | [.ly](https://www.mutopiaproject.org/ftp/PachelbelJ/CanonInD/CanonInD.ly) |
| `soldiers-joy.ly` | Traditional, Soldier's Joy | Taj Morton | Public Domain | [.ly](https://www.mutopiaproject.org/ftp/Traditional/soldiers-joy/soldiers-joy.ly) |
| `Gavotte.ly` | G. B. Martini, Gavotte | Fabien Mirloup | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [.ly](https://www.mutopiaproject.org/ftp/MartiniGB/Gavotte/Gavotte.ly) |
| `division-violin-13.ly` | Baltzar, A Prelude for the Violin (Division Violin no. 13) | Allen Garvin | Public Domain | [.ly](https://www.mutopiaproject.org/ftp/BaltzarT/division-violin-13/division-violin-13.ly) |
| `PachelbelGigue-lys.zip` | Pachelbel, Gigue | Urs Metzger | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [zip](https://www.mutopiaproject.org/ftp/PachelbelJ/PachelbelGigue/PachelbelGigue-lys.zip) |
| `spring-lys.zip` | Vivaldi, La Primavera (Spring) | Anonymous | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [zip](https://www.mutopiaproject.org/ftp/VivaldiA/O8/spring/spring-lys.zip) |
| `sonate2-lys.zip` | Reger, Sonata op. 42 no. 2 for violin alone | Carl M. Bolstad | Public Domain | [zip](https://www.mutopiaproject.org/ftp/RegerM/O42/sonate2/sonate2-lys.zip) |
| `Blake_op2_no_1-lys.zip` | Benjamin Blake, Duett op. 2 no. 1 (violin and viola) | Huw Richards | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | [zip](https://www.mutopiaproject.org/ftp/BlakeB/Blake_op_2/Blake_op2_no_1/Blake_op2_no_1-lys.zip) |
| `romanze-lys.zip` | Ferdinand Laub, Romanze for violin and piano | Felix Janda | Public Domain | [zip](https://www.mutopiaproject.org/ftp/LaubF/O7/romanze/romanze-lys.zip) |
| `bach-bwv1041-part-violin-solo-lys.zip` | Bach, Violin Concerto no. 1 BWV 1041, violin solo | Federico Bruni and Javier Ruiz-Alma | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [zip](https://www.mutopiaproject.org/ftp/BachJS/BWV1041/bach-bwv1041-part-violin-solo/bach-bwv1041-part-violin-solo-lys.zip) |
| `wohlfahrt-op45.ly.in` | Franz Wohlfahrt, Sixty Studies op. 45 (ed. Gaston Blay) | Philipp Büttgenbach (2016) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | sent by a user as `.ly.in.txt` (2026-12-22); an m4 template, no MIDI: checked against the file's own bar numbers |

The MIDI files in `midi/` come from the same Mutopia folders (the `.mid` or `-mids.zip` next to each source),
under the same licence as their piece. The Rieding concerto used for the built-in tune has its own folder,
`third_party/rieding-op35/`.
