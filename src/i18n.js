(function () {
  var P = { '1st': '一把位', '2nd': '二把位', '3rd': '三把位', '\u2160': '一把位', '\u2161': '二把位', '\u2162': '三把位' };   /* the position buttons show Ⅰ Ⅱ Ⅲ in English (Trix) */
  var DICT = {
    /* chrome */
     'Switch tool': '切换工具', 'Settings': '设置', 'Done': '完成', 'Check for updates': '检查更新', 'Checking…': '正在检查…', 'Up to date': '已是最新版本', 'Can’t check while offline': '离线时无法检查',
    'Automatic update check': '自动检查更新', 'New version': '新版本', 'Update required': '需要更新', 'Later': '以后再说', 'Update': '更新', 'Download': '下载', 'Install it over this app: your imported pieces, practice time, string change history and settings are all kept.': '直接覆盖安装即可：导入的曲谱、练习时间、换弦记录和设置都会保留。', 'Your imported pieces, practice time, string change history and settings are all kept.': '导入的曲谱、练习时间、换弦记录和设置都会保留。',
    'Fingerboard': '指板', 'Tuner': '调音器', 'Metronome': '节拍器',
    'Violin Toolkit': '小提琴工具箱',
    
    
    'Language': '语言', 'Beat flash': '节拍闪屏', 'Dial click': '转盘提示音', 'Appearance': '外观', 'Light': '浅色', 'Dark': '深色', 'Automatic': '自动', 'Colour': '颜色',
    'Calm teal': '静谧青', 'Sage green': '鼠尾草绿', 'Slate blue': '石板蓝', 'Soft violet': '柔紫', 'Classic': '经典',
    /* fingerboard */
     'Position': '把位',
    'Auto vibrato': '自动揉弦', 'On': '开', 'Off': '关', 'Major': '大调', 'Minor': '小调', 'Pitch Check': '音准检测',
    '1st position': '一把位', '2nd position': '二把位', '3rd position': '三把位',
    'starting microphone…': '正在启动麦克风…', 'microphone unavailable': '此处无法使用麦克风',
    'audio not supported': '不支持音频', 'listening…': '聆听中…', 'microphone blocked': '麦克风已被禁用',
    'in tune': '音准正确', 'off the board': '超出指板',
    'no sharps or flats': '无升降号', 'no ♯ or ♭': '无升降号',
    /* metronome */
    'Symbols': '符号', 'MIDI Player': 'MIDI 播放器', 'Play': '播放', 'Pause': '暂停', 'MIDI player': 'MIDI 播放器',  'Import': '导入', 'Delete this file': '删除这个文件', 'This file plays now, but there is no room to keep it for next time.': '这个文件现在可以播放，但没有空间留到下次。', 'Tune': '曲目', 'Back to start': '回到开头', 'Loop': '循环', 'Mixer': '混音', 'Violin': '小提琴', 'Accompaniment': '伴奏', 'Violin volume': '小提琴音量', 'Accompaniment volume': '伴奏音量', 'Metronome volume': '节拍器音量', 'This tune has no accompaniment.': '这首曲子没有伴奏。', 'Full screen': '全屏', 'Exit full screen': '退出全屏', 'This is not a MIDI or MusicXML file.': '这不是 MIDI 或 MusicXML 文件。', 'This MusicXML file could not be read.': '无法读取这个 MusicXML 文件。', 'This browser can’t open compressed MusicXML (.mxl). Export the score as uncompressed MusicXML (.musicxml) instead.': '这个浏览器无法打开压缩的 MusicXML（.mxl）。请把乐谱导出为未压缩的 MusicXML（.musicxml）。', 'This file has no score in it.': '这个文件里没有乐谱。', 'This MusicXML file is in the timewise layout, which the player can’t read. Export it again as MusicXML from your notation app.': '这个 MusicXML 文件是按时间排列的格式，播放器无法读取。请在打谱软件中重新导出为 MusicXML。', 'This file could not be read.': '无法读取这个文件。', 'Repeat a passage (A–B)': '反复播放一段（A–B）', 'Repeat bars': '反复小节', 'From bar (A)': '从第几小节（A）', 'To bar (B)': '到第几小节（B）', 'Repeat': '反复', 'Cancel': '取消', 'Imported piece': '导入的曲谱', 'Delete this file?': '删除这个文件？', 'Loop on': '循环：开', 'Loop off': '循环：关', 'A–B on': 'A–B 反复：开', 'A–B off': 'A–B 反复：关', 'More controls': '更多控制', 'Full width': '全宽显示', 'Back to normal size': '恢复正常大小', 'MIDI Player (playing)': 'MIDI 播放器（正在播放）', 'Clear': '清除', 'Clear practice time?': '清除练习时间？', 'This deletes all the practice dates and times stored on this device: the chart, days practised and total time all go back to zero. This can’t be undone.': '这会删除这台设备上保存的所有练习日期和时间：图表、练习天数和总练习时间都会归零。删除后无法恢复。', 'Privacy policy': '隐私政策', 'Privacy policy updated': '隐私政策已更新', 'Read the full policy': '阅读完整政策', 'Accept': '同意', 'Decline': '不同意', 'Not accepted': '尚未同意', 'Close': '关闭', 'The app needs your agreement to the privacy policy to run.': '需要你同意隐私政策才能使用本应用。', 'You are offline. The full policy opens when you are online; the summary above covers it.': '现在离线。联网后可以打开完整政策；上面的摘要已涵盖要点。', 'Violin Toolkit has no accounts and no cookies. Your settings, practice time, the strings you log, and downloaded and imported tunes stay on this device. The microphone (tuner, Pitch Check, Play-along) is analysed on this device as you play and never recorded. The only time the app goes online is to check for a new version (it sends the app version, the kind of app and a random number made on this device, which we count) and to fetch a built-in tune the first time you play it (only Twinkle and Ode come inside the app) and, in the phone apps, to check that a saved one is still the version on the website. Links that leave the app, such as Report an issue, open your browser only after you confirm. Report an issue fills in the app version and that random number, which you can delete before posting.': '小提琴工具箱没有账号，不使用 Cookie。你的设置、练习时间、你记录的琴弦以及下载和导入的曲目都只存在这台设备上。麦克风（调音器、音准检查、跟音练习）的声音只在这台设备上即时分析，从不录音。应用只在两种情况下联网：检查新版本（会发送应用版本、应用类型和在这台设备上生成的一个随机数，我们会统计这些），以及首次播放某首内置曲目时下载它（应用里只自带《小星星》和《欢乐颂》），在手机应用里还会检查已保存的内置曲目是否仍是网站上的版本。通往应用外部的链接（例如“报告问题”）要在你确认后才会打开浏览器。“报告问题”会预先填好应用版本和这个随机数，发布前可以删掉。', 'Delete': '删除', 'This piece was imported from your own file. The exported pages are for your personal use. Before sharing or selling them, make sure the original score\'s licence or copyright allows it.': '这首曲子来自你导入的文件。导出的乐谱仅供个人使用。分享或出售之前，请先确认原乐谱的许可或版权允许这样做。', 'Only the fingerings added by Violin Toolkit are CC0.': '只有小提琴工具箱添加的指法以 CC0 发布。', 'Choose a MIDI or MusicXML file (.mid, .midi, .musicxml, .xml or .mxl).': '请选择 MIDI 或 MusicXML 文件（.mid、.midi、.musicxml、.xml 或 .mxl）。', 'Vibrato on long notes': '长音揉弦', 'Updates come from Google Play': '更新通过 Google Play 进行', 'Choose a built-in tune or one you imported.': '选择内置曲目或你导入的曲目。', 'Play counts in, then each note lights up on the fingerboard as the score scrolls by with its fingering. − and + change the speed; Loop and A–B repeat the tune or a passage.': '播放前先数拍，然后每个音在指板上亮起，乐谱带着指法滚动。− 和 + 调整速度；循环和 A–B 可反复整首或一段。', 'Levels for the violin, accompaniment and metronome, and vibrato on long notes.': '调节小提琴、伴奏和节拍器的音量，以及长音揉弦。', 'A bigger score and the whole fingerboard. On a phone, just turn it sideways.': '更大的乐谱和完整的指板。手机上只要横过来即可。', 'Add a MIDI or MusicXML file. The violin part lights up and the other parts play along.': '添加 MIDI 或 MusicXML 文件。小提琴声部会亮起，其他声部一起伴奏。', 'Play and follow along': '播放并跟着看', 'Import your own': '导入自己的文件', 'Touch a coloured note to hear it.': '按住彩色音符即可听到它。', 'Hold for 3 seconds and it keeps sounding, like a tuning fork. Tap anywhere to stop.': '按住 3 秒后松手也会继续发声，像音叉一样。点任意处停止。', 'Pick a major or minor key; swipe a row for more. Notes outside the key are grey.': '选择大调或小调，左右滑动查看更多。调外的音显示为灰色。', 'Tap here to pick a major or minor key. Notes outside the key are grey.': '点这里选择大调或小调。调外的音显示为灰色。', 'Equal, Just or Pythagorean tuning. The notes on the board move to match.': '平均律、纯律或五度相生律。指板上的音会随之移动。', 'Switch the hand between 1st, 2nd and 3rd position. Each note shows the finger that plays it.': '在一把位、二把位和三把位之间切换。每个音都标有所用的手指。', 'Tap it and play a note: a disc shows where it lands. On the note is in tune, below is sharp, above is flat.': '点它然后演奏一个音：圆盘显示它的位置。在音符上为准，偏下为偏高，偏上为偏低。', '1 Hz lower': '降低 1 Hz', '1 Hz higher': '升高 1 Hz', 'Update in Google Play': '在 Google Play 中更新', 'Update on the App Store': '在 App Store 中更新', 'Update now': '立即更新', 'Fingerings': '指法谱',  'Violin Toolkit has marked the note names, fingering, strings, and positions automatically and can make mistakes.': '小提琴工具箱自动标注了音名、指法、弦和把位，可能会有错误。', 'Fingered violin part': '标有指法的小提琴分谱', 'Fingerings: this tune on pages, as a PDF': '指法谱：把这首曲子排成页面，导出 PDF',  'Play in the MIDI player': '在 MIDI 播放器中播放', 'Export': '导出', 'Export as PDF': '导出 PDF', 'Minuet in G': 'G 大调小步舞曲', 'Minuets in G major and G minor, BWV Anh. 114–115': 'G 大调与 G 小调小步舞曲（BWV Anh. 114–115）', 'Minuet in G major, BWV Anh. 116': 'G 大调小步舞曲（BWV Anh. 116）', 'Gavotte': '加沃特舞曲', 'Gavotte by Martini': '马蒂尼：加沃特舞曲', 'Air (BWV 1068)': 'G弦上的咏叹调（原调）', 'Ave Maria': '圣母颂', 'Ständchen (Serenade)': '舒伯特小夜曲', 'The Swan (Le Cygne)': '天鹅', 'Humoresque No. 7': '幽默曲（第七首）', 'Habanera (Carmen)': '哈巴涅拉（卡门）', 'Grande Valse brillante (opening)': '华丽大圆舞曲（开头）', 'Spring (La primavera), 1st movement': '春 · 第一乐章', 'Score credits': '曲谱来源', 'The built-in tunes and the editions they come from. The compositions are public domain; each edition is used under the licence shown.': '内置曲目及其所用的乐谱版本。乐曲本身均属公有领域；各版本按所示许可使用。', 'Fingerings pages made from the built-in tunes carry the licence of their source, shown at the foot of each page; the fingerings and layout added by Violin Toolkit are released under CC0.': '用内置曲目生成的指法谱沿用其来源的许可（见每页页脚）；小提琴工具箱添加的指法和排版以 CC0 发布。', 'Opening the score…': '正在打开乐谱…', 'Downloading this tune…': '正在下载这首曲子…', 'This tune downloads the first time you play it. Connect to the internet and choose it again.': '这首曲子第一次播放时需要下载。请连接网络后再选择一次。', 'Playback position': '播放进度', 'Twinkle, Twinkle, Little Star': '小星星', 'Ode to Joy': '欢乐颂', 'Canon': '卡农', 'Canon in D, P. 37': '卡农（D 大调，P. 37）', 'In the Hall of the Mountain King': '在山魔王的宫殿里', 'Serenade': '小夜曲', 'Serenade (K525), 1st movement': '小夜曲（K525）· 第一乐章', 'Autumn (L\'autunno), 1st movement': '秋 · 第一乐章', 'Por una Cabeza': '一步之遥', 'Winter (L\'inverno), 1st movement': '冬 · 第一乐章', 'Summer (L\'estate), 3rd movement': '夏 · 第三乐章', 'Winter (L\'inverno), 2nd movement': '冬 · 第二乐章', 'Concerto in A minor (RV 356), 1st movement': 'A 小调协奏曲（RV 356）· 第一乐章', 'Romance No. 2 in F major, Op. 50': 'F 大调第二浪漫曲（Op. 50）', 'Romance No. 1 in G major, Op. 40': 'G 大调第一浪漫曲（Op. 40）', 'Ave Maria (Bach–Gounod)': '圣母颂（巴赫–古诺）', 'Élégie': '悲歌（马斯奈）', 'Concerto for Two Violins, BWV 1043, 1st movement': '双小提琴协奏曲（BWV 1043）· 第一乐章', 'Violin Concerto in A minor, BWV 1041, 1st movement': 'A 小调小提琴协奏曲（BWV 1041）· 第一乐章', 'Violin Concerto in E major, BWV 1042, 1st movement': 'E 大调小提琴协奏曲（BWV 1042）· 第一乐章', 'Sonata in A major, HWV 361, 1st movement (Andante)': 'A 大调奏鸣曲（HWV 361）· 第一乐章（行板）', 'Sonata in A major, HWV 361, 2nd movement (Allegro)': 'A 大调奏鸣曲（HWV 361）· 第二乐章（快板）', 'Sonata in A major, HWV 361, 3rd movement (Adagio)': 'A 大调奏鸣曲（HWV 361）· 第三乐章（柔板）', 'Sonata in A major, HWV 361, 4th movement (Allegro)': 'A 大调奏鸣曲（HWV 361）· 第四乐章（快板）', 'Sonata in F major, HWV 370, 1st movement (Adagio)': 'F 大调奏鸣曲（HWV 370）· 第一乐章（柔板）', 'Sonata in F major, HWV 370, 2nd movement (Allegro)': 'F 大调奏鸣曲（HWV 370）· 第二乐章（快板）', 'Sonata in F major, HWV 370, 3rd movement (Largo)': 'F 大调奏鸣曲（HWV 370）· 第三乐章（广板）', 'Sonata in F major, HWV 370, 4th movement (Allegro)': 'F 大调奏鸣曲（HWV 370）· 第四乐章（快板）', 'Sonata in G minor, 1st movement (Grave)': 'G 小调奏鸣曲 · 第一乐章（庄板）', 'Sonata in G minor, 2nd movement (Courante)': 'G 小调奏鸣曲 · 第二乐章（库朗特舞曲）', 'Sonata in G minor, 3rd movement (Adagio)': 'G 小调奏鸣曲 · 第三乐章（柔板）', 'Sonata in G minor, 4th movement (Vivace)': 'G 小调奏鸣曲 · 第四乐章（活泼的快板）', 'Greensleeves': '绿袖子', "Soldier's Joy": '士兵的欢乐', 'The Holly and the Ivy': '冬青和常春藤', 'Home! Sweet Home!': '甜蜜的家', 'Heidenröslein': '野玫瑰', 'An die Musik': '致音乐', 'Die Forelle (The Trout)': '鳟鱼', 'Der Lindenbaum': '菩提树', 'Caprice No. 24 in A minor, Op. 1': 'A 小调第 24 首随想曲（Op. 1）', 'Concerto in B minor, Op. 35, 1st movement': 'B 小调协奏曲（Op. 35）· 第一乐章', 'Replace this file?': '替换这个文件？', 'Report an issue': '报告问题', 'This tune has been updated. Update the app to play it.': '这首曲子已更新。请更新应用后再播放。', 'Full fingerings': '全部指法', 'Full fingerings + pitch + octave': '全部指法＋音名＋八度', 'Full fingerings + solfège + octave': '全部指法＋唱名＋八度', 'Full fingerings + pitch': '全部指法＋音名', 'Full fingerings + solfège': '全部指法＋唱名', 'Full + pitch + octave': '全部＋音名＋八度', 'Full + solfège + octave': '全部＋唱名＋八度', 'Full + pitch': '全部＋音名', 'Full + solfège': '全部＋唱名', 'Medium fingerings': '中等指法', 'Minimum fingerings': '最少指法', 'Note size': '音符大小', 'Note size on pages': '谱页音符大小', 'Small': '小', 'Large': '大', 'Small notes': '小号音符', 'Medium notes': '中号音符', 'Large notes': '大号音符', 'Full': '全部', 'Medium': '中等', 'Minimum': '最少', 'Fingerings shown': '显示的指法', 'Tap here to choose what the pages show: every fingering with each note’s name under it (pitch name or solfège, with or without the octave), every fingering, or fewer. Settings has the same choice.': '点这里选择谱页显示的内容：全部指法加每个音下面的音名或唱名（可带八度）、全部指法，或更少的指法。设置里也有同样的选项。', 'The same tunes as the MIDI player, laid out on pages.': '与 MIDI 播放器相同的曲目，排成页面。', 'Fingers and positions': '指法和把位', 'Each note shows its finger in its string’s colour; Roman numerals mark the position. Tap a note to play from there.': '每个音都用所在弦的颜色标出指法；罗马数字表示把位。点一个音即可从那里开始播放。', 'Plays the tune; a line follows along on the pages.': '播放乐曲，页面上有一条线跟着走。', 'More controls': '更多控制', 'Back to start, speed, Mixer, Loop and A–B.': '回到开头、速度、混音、循环和 A–B。', "Choose the piece to play: the same tunes as the MIDI player and Fingerings.": "选择要演奏的曲子：和 MIDI 播放器、指法谱是同样的曲目。", "Pages or Live": "谱页或实时", "Pages shows the Fingerings pages; Live shows the scrolling score and the fingerboard. You can switch during a take.": "谱页显示指法谱的页面；实时显示滚动的乐谱和指板。演奏中也可以切换。", "Start a take": "开始一次演奏", "Tap Start, choose headphones or no sound, and play along after the count-in. Tap Stop when you are done.": "点“开始”，选择戴耳机或不出声，数拍后跟着演奏。演奏完点“停止”。", "Microphone": "麦克风", "The bar shows the microphone hears you. During a take a needle shows the note you play and how far off it is.": "这条横条表示麦克风听到了你。演奏时会有指针显示你拉的音以及偏差多少。", "Listen first": "先听一听", "Speed, Mixer, A–B and zoom, to listen and practise. A take plays at the speed set here.": "速度、混音、A–B 和缩放，用来试听和练习。正式演奏时按这里设定的速度。", "Your result": "你的结果", "How many notes were in tune and on time. The bar shows the green, amber, red and missed share.": "有多少音音准合格、节奏合格。横条显示合格、接近、偏差和未录到的比例。", "Shadow notes": "影子音符", "Each note you played is drawn as a coloured shadow: higher or lower when sharp or flat, moved left or right when early or late, with a longer or shorter stem when held too long or cut short. Each bar gets a light green, amber or red background.": "你拉的每个音都画成一个彩色的影子：偏高或偏低时画得高一些或低一些，抢拍或拖拍时向左或向右移，拉得太长或太短时符干变长或变短。每个小节会有浅绿、浅黄或浅红的底色。", "Tap a note": "点一个音", "Tap a note for its card: how many cents off, how early or late, and on the fingerboard where your finger landed and how far to move it.": "点一个音可以看它的卡片：偏差多少音分、早了或晚了多少，以及在指板上你的手指落在哪里、该移动多远。", "Pitch, Timing or Both": "音准、节奏或两者", "Show only the pitch marks, only the timing marks, or both.": "只显示音准标记、只显示节奏标记，或两者都显示。", 'Save the pages as a PDF to print or share.': '把页面存成 PDF，用来打印或分享。', 'Open this link?': '打开这个链接？', 'Open': '打开', 'Replace': '替换', 'Hungarian Dance No. 5': '匈牙利舞曲第五号', 'Csárdás': '查尔达什舞曲', 'La Campanella (Violin Concerto No. 2, Rondo)': '钟（第二小提琴协奏曲 · 回旋曲）', 'Gavotte en Rondeau, BWV 1006': '加沃特舞曲（BWV 1006）', 'Andante, BWV 1003': '行板（BWV 1003）', 'Adagio, BWV 1001': '柔板（BWV 1001）', 'Preludio, BWV 1006': '前奏曲（BWV 1006）', 'Orpheus in the Underworld (Can-Can)': '天堂与地狱（康康舞）', 'Swan Lake: Dance of the Little Swans': '天鹅湖 · 四小天鹅舞曲', 'Wiegenlied (Lullaby)': '摇篮曲', 'Après un rêve': '梦后', "String Quartet 'Emperor', 2nd movement (theme)": '皇帝四重奏 · 第二乐章（主题）', 'String Quartet No. 1, 2nd movement (Andante cantabile)': '第一弦乐四重奏 · 如歌的行板', "String Quartet No. 12 'American', 2nd movement": '美国四重奏 · 第二乐章', 'String Quartet No. 2, 3rd movement (Nocturne)': '第二弦乐四重奏 · 夜曲', 'Méditation (Thaïs)': '沉思（泰伊思）', 'Violin Concerto in D major, Op. 61, 1st movement (opening)': 'D 大调小提琴协奏曲（Op. 61）· 第一乐章（开头）', 'Violin Concerto in D major, Op. 35, 1st movement (opening)': 'D 大调小提琴协奏曲（Op. 35）· 第一乐章（开头）', 'Violin Concerto in E minor, Op. 64, 1st movement (opening)': 'E 小调小提琴协奏曲（Op. 64）· 第一乐章（开头）', 'This is not a MIDI file.': '这不是 MIDI 文件。', 'This MIDI file keeps time in a way the player can’t read.': '播放器无法读取这个 MIDI 文件的计时方式。', 'This file has no notes.': '这个文件里没有音符。', 'This file has only drums or sound effects.': '这个文件只有打击乐或音效。', 'Multiple sound tracks detected. The MIDI player only supports MIDI files with a single violin solo track.': '检测到多个音轨。MIDI 播放器只支持仅含一个小提琴独奏音轨的 MIDI 文件。', 'Every note in this file is below the violin’s G string.': '这个文件的所有音符都低于小提琴的 G 弦。', 'This MIDI file could not be read.': '无法读取这个 MIDI 文件。', 'The tune was added, but it could not be shown. Choose it again from the list.': '乐曲已添加，但无法显示。请在列表中重新选择它。',   'Tap ▶ to play.': '点 ▶ 播放。', 'Colour key': '颜色说明', 'This piece is in a newer version of the app. Update the app to open it.': '这首曲子在新版应用里。请更新应用后再打开。', 'Downloading the score…': '正在下载乐谱…', 'This tune needs the internet once. Choose it again when you are online.': '这首曲子需要先联网下载一次，联网后再选它。', 'Saved on this device. It opens offline from now on.': '已保存到本设备，以后可离线打开。', 'This tune plays now but could not be saved for offline use.': '这首曲子可以播放，但无法保存以便离线使用。', 'The download failed: no internet, or no answer from the website. Check the connection and choose the tune again.': '下载失败：没有网络，或网站没有响应。请检查网络后再次选择这首曲子。', 'The download failed: the website returned an error. Choose the tune again to retry.': '下载失败：网站返回了错误。请再次选择这首曲子重试。', 'The downloaded score could not be read. Choose the tune again to retry.': '下载的乐谱无法读取。请再次选择这首曲子重试。', 'This score could not be read.': '无法读取这份乐谱。',  'Search': '搜索', 'Search symbols': '搜索符号', 'No symbols match.': '没有匹配的符号。', 'Notes': '音符', 'Bowing': '弓法', 'Accidentals': '变音记号',
    'Quaver (eighth note)': '八分音符', 'Crotchet (quarter note)': '四分音符', 'Minim (half note)': '二分音符', 'Semibreve (whole note)': '全音符',
    '½ beat in 4/4': '4/4 拍中占半拍', '1 beat in 4/4': '4/4 拍中占 1 拍', '2 beats in 4/4': '4/4 拍中占 2 拍', '4 beats in 4/4': '4/4 拍中占 4 拍',
    'Up bow': '上弓', 'Push, tip to frog': '推弓：弓尖到弓根', 'Down bow': '下弓', 'Pull, frog to tip': '拉弓：弓根到弓尖',
    'Flat': '降号', 'Semitone lower': '降低半音', 'Natural': '还原号', 'Cancels ♯ or ♭': '取消 ♯ 或 ♭', 'Sharp': '升号', 'Semitone higher': '升高半音',
    /* symbols */
    'Rests': '休止符', 'Articulation': '演奏法', 'Left hand': '左手', 'Dynamics': '力度', 'Expression': '表情', 'Ornaments': '装饰音', 'Repeats and jumps': '反复与跳转',
    'Clef and time': '谱号与拍号', 'Other': '其他', 'Semiquaver (16th note)': '十六分音符', '¼ beat in 4/4': '4/4 拍中占 1/4 拍', 'Dotted crotchet': '附点四分音符', 'Dotted quaver': '附点八分音符', '¾ beat in 4/4': '4/4 拍中占 3/4 拍', 'A dot adds half the note’s value: ½ + ¼ = ¾ beat. Usually followed by a semiquaver to fill the beat.': '附点使音符增加一半时值：½ + ¼ = ¾ 拍。后面通常跟一个十六分音符，凑满一拍。', 'Shorter than a demisemiquaver': '比三十二分音符还短', 'Demisemiquaver (32nd note)': '三十二分音符', '⅛ beat in 4/4': '4/4 拍中占 1/8 拍', 'Half a semiquaver: eight of them fill one beat in 4/4.': '十六分音符的一半：在 4/4 拍中八个占一拍。', 'Dotted semiquaver': '附点十六分音符', '⅜ beat in 4/4': '4/4 拍中占 3/8 拍', 'A dot adds half the note’s value: ¼ + ⅛ = ⅜ beat.': '附点使音符增加一半时值：¼ + ⅛ = ⅜ 拍。',
    '1½ beats in 4/4': '4/4 拍中占 1 拍半', 'Dotted minim': '附点二分音符', '3 beats in 4/4': '4/4 拍中占 3 拍', 'Two quavers': '二八节奏', 'Slur': '连弓',
    'Several notes in one bow': '一弓拉几个音', 'Tie': '连音线', 'Hold as one longer note': '两个音连成一个', 'Slurred staccato': '连弓断奏',
    'Stop between notes, one bow': '同一弓中音音分开', 'Portato (louré)': '连弓保持音', 'Gently pulse each note, one bow': '同一弓中每音轻轻分开', 'Tremolo': '震音',
    'Fast short bows near the tip': '弓尖快速来回', 'Pizzicato': '拨弦', 'Pluck with a finger': '用手指拨弦', 'Arco': '用弓', 'Back to the bow': '恢复用弓拉',
    'Left-hand pizzicato': '左手拨弦', 'Pluck with the left hand': '用左手手指拨', 'Col legno': '弓杆奏', 'Play with the stick': '用弓杆击弦', 'Sul ponticello': '近码奏',
    'Near the bridge, glassy': '靠近琴码，声音发虚', 'Sul tasto': '指板上奏', 'Over the fingerboard, soft': '在指板上方，声音柔和', 'Separate bows': '分弓',
    'Smooth, one note a bow': '一弓一音，连贯', 'Martelé': '顿弓', 'Bite, then release': '先压弦再快速放开', 'Spiccato': '跳弓', 'Bow bounces off the string': '弓离弦弹跳',
    'Whole bow': '全弓', 'Upper half': '上半弓', 'Lower half': '下半弓', 'At the frog': '弓根', 'At the tip': '弓尖', 'Double sharp': '重升号',
    'Two semitones higher': '升高两个半音', 'Double flat': '重降号', 'Two semitones lower': '降低两个半音', 'Semibreve rest': '全休止符',
    'A whole bar of silence': '整小节休止', 'Minim rest': '二分休止符', 'Crotchet rest': '四分休止符', 'Quaver rest': '八分休止符', 'Semiquaver rest': '十六分休止符',
    'Staccato': '断奏', 'Short and separated': '短而分开', 'Staccatissimo': '顿音', 'Very short': '非常短促', 'Tenuto': '保持音',
    'Full length, leaned on': '时值拉满，稍加重', 'Accent': '重音', 'Stronger start': '这个音加重', 'Marcato': '强重音', 'Strong accent': '比重音更强', 'Fermata': '延长记号',
    'Hold it longer': '拉长停留', 'Breath mark': '换气记号', 'Short lift': '稍作停顿、提弓', 'Caesura': '中止记号', 'Full stop, then go on': '完全停顿后继续',
    'Fingering': '指法', '0 open, 1–4 index to little': '0 空弦，1–4 食指到小指', 'Strings': '弦号',
    'I = E, II = A, III = D, IV = G': 'I 为 E 弦，II 为 A 弦，III 为 D 弦，IV 为 G 弦', 'On the G string': '在 G 弦上拉', 'Stay on one string': '保持在同一根弦',
    'Harmonic': '自然泛音', 'Touch the string lightly': '手指轻触弦', 'Artificial harmonic': '人工泛音', 'Press low, touch the diamond': '下指按弦，上指轻触',
    'Glissando': '滑音', 'Slide between the notes': '在两音间滑动', 'Vibrato': '揉弦', 'Without vibrato': '不揉弦', 'Softest': '极弱', 'Very soft': '很弱',
    'Soft': '弱', 'Fairly soft': '中弱', 'Fairly loud': '中强', 'Loud': '强', 'Very loud': '很强', 'Loudest': '极强', 'Sudden accent': '突强',
    'Also sf, fz': '也写作 sf、fz', 'Loud, then soft': '强后弱', 'Accent, then soft': '突强后弱', 'Suddenly soft': '突然变弱', 'Get louder': '渐强',
    'Get softer': '渐弱', 'dim. or decresc.': 'dim. 或 decresc.', 'Dying away': '渐消失', 'Metronome mark': '速度记号', '120 beats a minute': '每分钟 120 拍',
    'Broad, very slow': '广板', 'Fairly broad': '小广板', 'Slow': '柔板', 'Walking pace': '行板', 'Moderate': '中板', 'Fast and lively': '快板',
    'Lively': '活泼的快板', 'Very fast': '急板', 'As fast as possible': '最急板', '200 BPM and up': '200 BPM 以上', 'Gradually slower': '渐慢',
    'Slowing down': '渐慢（更平缓）', 'Smoother than rit.': '比 rit. 更平缓', 'Gradually faster': '渐快', 'Back to the tempo': '回原速',
    'Back to the first tempo': '回到最初速度', 'Flexible tempo': '自由速度', 'Sweetly': '柔和地', 'Singing': '如歌地', 'Expressively': '有表情地', 'Smoothly': '连贯地',
    'Lightly': '轻巧地', 'Marked': '着重地', 'Majestically': '庄严地', 'With spirit': '有活力地', 'Sustained': '持续地', 'Calmly': '安静地', 'Agitated': '激动地',
    'Gracefully': '优雅地', 'Very': '很', 'A little': '稍', 'Little by little': '逐渐地', 'More': '更', 'Less': '较少', 'Always': '始终', 'Trill': '颤音',
    'Alternate fast with the note above': '与上方音快速交替', 'Mordent': '上波音', 'Note, note above, note': '主音、上方音、主音', 'Lower mordent': '下波音',
    'Note, note below, note': '主音、下方音、主音', 'Turn': '回音', 'Above, note, below, note': '上方音、主音、下方音、主音', 'Inverted turn': '逆回音',
    'Below, note, above, note': '下方音、主音、上方音、主音', 'Appoggiatura': '倚音', 'Leaning note, takes time': '占用主音的时值', 'Acciaccatura': '短倚音',
    'Crushed in, very quick': '极快地带过', 'Start repeat': '反复开始', 'End repeat': '反复结束', 'Go back and play again': '返回再拉一遍',
    '1st and 2nd endings': '第一、第二结尾', 'Skip ending 1 the second time': '第二遍跳过第一结尾', 'Da capo': '从头反复', 'Back to the beginning': '回到开头',
    'Dal segno': '从记号处反复', 'Back to the sign': '回到记号处', 'The end': '结束', 'Where the music ends after a jump back': '跳回后在此结束', 'Segno (sign)': '记号',
    'Where dal segno jumps back to': '从记号处反复时跳回这里', 'Coda': '尾声', 'Jump to the ending': '跳到结尾段', 'Bar repeat': '小节反复', 'Play the last bar again': '重复上一小节',
    'Treble clef': '高音谱号', 'The violin clef': '小提琴用的谱号', 'Common time': '四四拍', 'Same as 4/4': '相当于 4/4', 'Cut time': '二二拍', 'Same as 2/2': '相当于 2/2',
    'Octave higher': '高八度', 'Octave lower': '低八度', 'Back to written pitch': '回到原音高', 'With mute': '加弱音器', 'Without mute': '去掉弱音器', 'Divided': '分奏',
    'Split the part': '声部分开拉', 'Together again': '齐奏', 'One player': '独奏', 'Everyone': '全体', 'Carry on the same way': '同前', 'Go straight on': '紧接',
    'No break': '不停顿', 'Turn quickly': '快翻页',
    /* symbol explanations (hold a symbol) */
    'Half a crotchet. Two quavers fill one beat in 4/4; count them “1-and”.': '四分音符的一半。在 4/4 拍中两个八分音符为一拍，数作“1-和”。',
    'The usual beat note: one click of the metronome in 4/4, 3/4 or 2/4.': '最常见的拍子单位：在 4/4、3/4、2/4 拍中就是节拍器的一下。',
    'Lasts two crotchets. Keep the bow moving evenly for both beats.': '时值等于两个四分音符。两拍之内运弓要均匀。',
    'Lasts four crotchets, a whole bar of 4/4. Plan the bow so it lasts.': '时值等于四个四分音符，即 4/4 拍的一整小节。要计划好弓的分配。',
    'A quarter of a crotchet. Four of them fill one beat; count “1-e-and-a”.': '四分音符的四分之一。四个十六分音符为一拍。',
    'A dot adds half the note’s value: 1 + ½ = 1½ beats. Often followed by a quaver.': '附点增加原音符一半的时值：1 + ½ = 1 拍半。后面常跟一个八分音符。',
    '2 + 1 = 3 beats, a whole bar of 3/4.': '2 + 1 = 3 拍，正好是 3/4 拍的一整小节。',
    'Quavers joined by a beam make one beat together. Beams group notes by the beat.': '用符杠连在一起的两个八分音符合为一拍。符杠按拍子把音符分组。',
    'Push the bow from the tip towards the frog. Often used for upbeats and lighter notes.': '从弓尖向弓根推弓。常用于弱起拍和较轻的音。',
    'Pull the bow from the frog towards the tip. Naturally heavier; used for strong beats.': '从弓根向弓尖拉弓。自然较重，常用于强拍。',
    'A curved line over different notes: play them all in one bow, changing notes with the left hand only.': '跨在不同音上的弧线：这些音在一弓内拉完，只用左手换音。',
    'A curve between two notes of the same pitch: play one long note lasting both values. Don’t restart it.': '连接两个相同音高的弧线：合成一个长音，时值相加，第二个音不重新发音。',
    'Dots under a slur: several short notes in one bow direction, stopping the bow between them.': '连线下加点：同一方向的一弓中拉几个短音，音与音之间停弓。',
    'Lines under a slur: one bow, with a gentle swell on each note so they are joined but each one is heard.': '连线下加横线：一弓内每个音轻轻加压，音与音相连但各自清楚。',
    'Slashes on the stem: move the bow back and forth as fast as possible, near the tip, with a loose wrist.': '符干上的斜线：在弓尖附近、手腕放松，尽快地来回运弓。',
    'Pluck the string with the right index finger instead of bowing. Hold the bow in your hand meanwhile.': '用右手食指拨弦，不用弓。拨弦时弓仍握在手里。',
    'Return to bowing after pizzicato.': '拨弦之后恢复用弓拉奏。',
    'A + over the note: pluck it with a left-hand finger, often the 4th finger, usually on an open string.': '音符上的 +：用左手手指拨弦（常用四指），多用于空弦。',
    'Turn the bow and strike or draw the string with the wooden stick. A dry, ticking sound.': '把弓翻过来，用弓杆击弦或擦弦，声音干而有敲击感。',
    'Bow very close to the bridge for a thin, glassy, whistling sound.': '在非常靠近琴码处运弓，发出细而发虚、带哨音的声音。',
    'Bow over the end of the fingerboard for a soft, flute-like sound.': '在指板末端上方运弓，声音柔和，像长笛。',
    'One note per bow (détaché), changing bow smoothly with no gap and no accent.': '一弓一个音（détaché），换弓平稳，不留空隙也不加重音。',
    '“Hammered”: press the bow into the string, release with a quick stroke, then stop. Each note starts with a bite.': '“锤击”：先把弓压住弦，快速放开拉出，再停住。每个音开头都有咬弦感。',
    'Let the bow drop and bounce off the string near its balance point. Short, light, separate notes.': '在弓的平衡点附近让弓落下并弹离琴弦。音短、轻、分开。',
    'Use the full length of the bow, frog to tip.': '使用整根弓，从弓根到弓尖。',
    'Play in the half of the bow towards the tip. Lighter.': '在靠近弓尖的那一半弓拉奏，声音较轻。',
    'Play in the half of the bow near the frog. Heavier, more control.': '在靠近弓根的那一半弓拉奏，较重，更好控制。',
    'Play close to the frog, where the bow is heaviest.': '在靠近弓根处拉奏，那里弓最重。',
    'Play near the tip, where the bow is lightest.': '在靠近弓尖处拉奏，那里弓最轻。',
    'Lowers the note by a semitone, until the end of the bar.': '把音降低半音，作用到本小节结束。',
    'Cancels a sharp or flat from the key signature or earlier in the bar.': '取消调号中或本小节前面出现的升号或降号。',
    'Raises the note by a semitone, until the end of the bar.': '把音升高半音，作用到本小节结束。',
    'Raises the note by two semitones (a whole tone).': '把音升高两个半音（一个全音）。',
    'Lowers the note by two semitones (a whole tone).': '把音降低两个半音（一个全音）。',
    'A block hanging below the 4th line: a whole bar of silence, in any time signature.': '挂在第四线下方的黑块：任何拍号下都表示整小节休止。',
    'A block sitting on the 3rd line: two beats of silence in 4/4.': '坐在第三线上方的黑块：在 4/4 拍中休止两拍。',
    'One beat of silence. Keep counting; lift or stop the bow.': '休止一拍。继续数拍，弓停住或提起。',
    'Half a beat of silence.': '休止半拍。',
    'A quarter of a beat of silence.': '休止四分之一拍。',
    'A dot above or below the note: play it short and separated, about half its length.': '音符上方或下方的点：短而分开地拉，约为原时值的一半。',
    'A wedge: even shorter and sharper than staccato.': '楔形记号：比断奏更短、更尖锐。',
    'A short line: hold the note for its full value, with a little weight.': '短横线：拉满音符的时值，稍加一点重量。',
    'Start this note louder than the notes around it, then let it settle.': '这个音开头比周围的音更强，然后自然减弱。',
    'A strong, heavy accent. Separate the note from the next.': '强而重的重音，与下一个音分开。',
    'Hold the note or rest longer than written, as long as feels right, then go on.': '把音或休止延长到超过原时值，长短凭感觉，然后继续。',
    'A small break: lift the bow briefly before the next note, without losing time.': '短暂的停顿：在下一个音前稍稍提弓，不拖慢速度。',
    '“Railroad tracks”: stop completely, then carry on. The pause is longer than a breath mark.': '“铁轨”记号：完全停住，再继续。比换气记号停得更久。',
    'Numbers above the notes: 0 open string, 1 index, 2 middle, 3 ring, 4 little finger.': '音符上方的数字：0 空弦，1 食指，2 中指，3 无名指，4 小指。',
    'Roman numerals name the string: I is E, II is A, III is D, IV is G.': '罗马数字表示弦：I 为 E 弦，II 为 A 弦，III 为 D 弦，IV 为 G 弦。',
    'Play the passage on one string for a single tone colour, shifting position instead of crossing strings.': '整段在同一根弦上拉，用换把代替换弦，保持统一音色。',
    'A small circle: touch the string lightly at that spot without pressing it down. A pure, whistling note.': '小圆圈：手指在该处轻触琴弦，不按下去，发出纯净的哨音。',
    'Press the lower note firmly with the 1st finger and touch the diamond note lightly with the 4th.': '一指用力按下方的音，四指在菱形音的位置轻触。',
    'Slide the finger along the string from one note to the next so the pitches in between are heard.': '手指沿弦从一个音滑到下一个音，听得到中间的音高。',
    'Rock the finger to make the pitch waver slightly. Warms the tone.': '手指来回摆动，使音高轻微波动，让音色更温暖。',
    'Senza vibrato: a plain, still tone.': 'Senza vibrato：不揉弦，平直安静的音色。',
    'Pianississimo: as soft as you can still play clearly.': 'Pianississimo：在仍能拉清楚的前提下尽量弱。',
    'Pianissimo: very soft. Use little bow weight, a bit nearer the fingerboard.': 'Pianissimo：很弱。弓压很轻，稍靠近指板。',
    'Piano. Light bow weight, a slower bow, a little nearer the fingerboard.': 'Piano。弓压轻、弓速慢，稍靠近指板。',
    'Mezzo piano. Softer than mf, but still a full, clear tone.': 'Mezzo piano。比 mf 弱，但音色仍要饱满清楚。',
    'Mezzo forte. A comfortable, full sound, the usual level when nothing is marked.': 'Mezzo forte。舒展饱满的音量，没有标记时通常就是这个力度。',
    'Forte: loud. More bow weight and speed, a bit nearer the bridge.': 'Forte：强。加大弓压和弓速，稍靠近琴码。',
    'Fortissimo. Lots of weight and bow speed near the bridge, without pressing so hard that the tone cracks.': 'Fortissimo。靠近琴码，加大弓压和弓速，但不要压到声音破裂。',
    'Fortississimo: as loud as possible without crushing the sound.': 'Fortississimo：在不压坏声音的前提下尽量强。',
    'Sforzando (sfz, sf, fz): a sudden strong accent on one note.': 'Sforzando（sfz、sf、fz）：在一个音上突然加强。',
    'Fortepiano: start the note loud, then drop to soft at once.': 'Fortepiano：音头强，随即变弱。',
    'Sforzando-piano: a sharp accent, then immediately soft.': 'Sforzando-piano：先突然加强，紧接着变弱。',
    'Subito piano: change to soft at once, with no diminuendo.': 'Subito piano：立刻变弱，不渐弱。',
    'Crescendo hairpin: get gradually louder over its length.': '渐强记号：在开口范围内逐渐变强。',
    'Diminuendo hairpin: get gradually softer over its length.': '渐弱记号：在收口范围内逐渐变弱。',
    'Morendo: fade away to nothing, often slowing a little too.': 'Morendo：逐渐消失，常常也略微变慢。',
    '120 crotchet beats per minute. Set the metronome to the number.': '每分钟 120 个四分音符拍。把节拍器调到这个数字。',
    'Largo: very slow and broad. 40–59 on this metronome.': 'Largo 广板：很慢而宽广。本节拍器 40–59。',
    'Larghetto: a little faster than largo. 60–65.': 'Larghetto 小广板：比广板稍快。60–65。',
    'Adagio: slow and at ease. 66–75.': 'Adagio 柔板：慢而舒展。66–75。',
    'Andante: a calm walking pace. 76–107.': 'Andante 行板：平静的步行速度。76–107。',
    'Moderato: moderate speed. 108–119.': 'Moderato 中板：中等速度。108–119。',
    'Allegro: fast and bright. 120–155.': 'Allegro 快板：快而明亮。120–155。',
    'Vivace: lively and quick. 156–175.': 'Vivace 活泼的快板：活泼而快。156–175。',
    'Presto: very fast. 176–199.': 'Presto 急板：很快。176–199。',
    'Prestissimo: as fast as you can play cleanly. 200 and up.': 'Prestissimo 最急板：在干净的前提下尽量快。200 以上。',
    'Ritardando: slow down gradually.': 'Ritardando：逐渐变慢。',
    'Rallentando: slow down gradually, usually more broadly than rit.': 'Rallentando：逐渐变慢，通常比 rit. 更宽广。',
    'Accelerando: speed up gradually.': 'Accelerando：逐渐加快。',
    'A tempo: return to the speed before the rit. or accel.': 'A tempo：回到 rit. 或 accel. 之前的速度。',
    'Tempo primo: return to the speed at the start of the piece.': 'Tempo primo：回到乐曲开头的速度。',
    'Rubato: stretch and push the beat for expression, keeping the overall pulse.': 'Rubato：为了表情把拍子拉长或推前，整体律动不变。',
    'Dolce: sweet and gentle.': 'Dolce：甜美柔和。',
    'Cantabile: in a singing style, long smooth bows.': 'Cantabile：如歌地，弓长而连贯。',
    'Espressivo: with feeling; use vibrato and shape the phrase.': 'Espressivo：有感情地，加揉弦，做出乐句起伏。',
    'Legato: smoothly connected, no gaps between notes.': 'Legato：连贯地，音与音之间没有空隙。',
    'Leggiero: light and nimble.': 'Leggiero：轻巧灵活。',
    'Marcato: each note clearly marked and stressed.': 'Marcato：每个音都清楚地强调。',
    'Maestoso: majestic and stately, not too fast.': 'Maestoso：庄严雄伟，不宜太快。',
    'Con brio: with vigour and spirit.': 'Con brio：充满活力和精神。',
    'Sostenuto: sustained, holding each note full.': 'Sostenuto：持续地，每个音都饱满地保持。',
    'Tranquillo: calm and peaceful.': 'Tranquillo：平静安宁。',
    'Agitato: restless and excited.': 'Agitato：不安而激动。',
    'Grazioso: graceful and elegant.': 'Grazioso：优雅地。',
    'Molto: very, as in molto rit. (slow down a lot).': 'Molto：很，例如 molto rit.（大幅减慢）。',
    'Poco: a little, as in poco rit.': 'Poco：稍微，例如 poco rit.。',
    'Poco a poco: gradually, as in poco a poco cresc.': 'Poco a poco：逐渐地，例如 poco a poco cresc.。',
    'Più: more, as in più mosso (more movement, faster).': 'Più：更，例如 più mosso（更快）。',
    'Meno: less, as in meno mosso (less movement, slower).': 'Meno：较少，例如 meno mosso（较慢）。',
    'Sempre: always, as in sempre legato.': 'Sempre：始终，例如 sempre legato。',
    'Alternate quickly between the written note and the note above it in the key, for the note’s full length.': '在整个时值内，与调内上方相邻的音快速交替。',
    'Play the note, quickly the note above, then the note again, all within the beat.': '先拉主音，快速拉上方音，再回到主音，都在拍内完成。',
    'Play the note, quickly the note below, then the note again.': '先拉主音，快速拉下方音，再回到主音。',
    'Four quick notes around the written one: above, the note, below, the note.': '围绕主音的四个快速音：上方音、主音、下方音、主音。',
    'The turn upside down: below, the note, above, the note.': '倒过来的回音：下方音、主音、上方音、主音。',
    'A small note without a slash leans on the main note and takes part of its time, often half.': '不带斜线的小音符倚靠在主音上，占用主音一部分时值（常为一半）。',
    'A small note with a slash is “crushed” in just before the beat, as fast as possible.': '带斜线的小音符在拍前极快地带过。',
    'Marks where a repeated section begins. If there is none, repeat from the beginning.': '标出反复段的开始。如果没有这个记号，就从头反复。',
    'Go back to the start repeat sign (or the beginning) and play the section again.': '回到反复开始记号（或开头），把这一段再拉一遍。',
    'Play the 1st ending the first time. On the repeat, skip it and play the 2nd ending.': '第一遍拉第一结尾；反复时跳过它，拉第二结尾。',
    'Go back to the very beginning. “Da capo al fine” means play until Fine.': '回到乐曲最开头。“Da capo al fine”表示拉到 Fine 结束。',
    'Go back to the segno sign and play on from there.': '回到记号（segno）处，从那里继续拉。',
    'Fine: where the piece ends after a jump back with da capo or dal segno.': 'Fine：从头或从记号处反复之后，乐曲在此结束。',
    'The sign that dal segno sends you back to.': 'Dal segno 跳回的位置记号。',
    'When you reach “to coda”, jump to the section marked with this sign, the ending.': '遇到“to coda”时，跳到标有此记号的结尾段。',
    'Play the previous bar again.': '把上一小节再拉一遍。',
    'Also called the G clef: its curl circles the G line. All violin music uses it.': '也叫 G 谱号：它的圈绕着 G 所在的第二线。小提琴谱都用它。',
    'This sign means 4/4: four crotchet beats in a bar.': '这个记号表示 4/4：每小节四个四分音符拍。',
    '¢ means 2/2: two minim beats in a bar. Feel it in two.': '¢ 表示 2/2：每小节两个二分音符拍，按两拍来感觉。',
    '8va: play the notes under the dotted line an octave higher than written.': '8va：虚线下的音比记谱高一个八度演奏。',
    '8vb: play an octave lower than written.': '8vb：比记谱低一个八度演奏。',
    'Loco: the 8va or 8vb ends; play as written.': 'Loco：8va 或 8vb 结束，按记谱演奏。',
    'Con sordino: clip the mute onto the bridge for a softer, veiled sound.': 'Con sordino：把弱音器夹在琴码上，声音变柔、朦胧。',
    'Senza sordino: take the mute off.': 'Senza sordino：取下弱音器。',
    'Divisi: in an orchestra, players sharing a stand split the notes, one taking the upper and one the lower.': 'Divisi：乐队中同谱架的两人分开拉，一人拉上方音，一人拉下方音。',
    'Unisono: everyone plays the same notes again after divisi.': 'Unisono：分奏之后大家重新拉相同的音。',
    'Solo: one player alone, often the leader.': 'Solo：一人独奏，常由首席担任。',
    'Tutti: everyone plays again after a solo.': 'Tutti：独奏之后全体一起拉。',
    'Simile: keep the same bowing or articulation as before.': 'Simile：继续使用与前面相同的弓法或演奏法。',
    'Attacca: start the next movement without a pause.': 'Attacca：不停顿，直接开始下一乐章。',
    'Volti subito: turn the page quickly, the music carries straight on.': 'Volti subito：快速翻页，音乐紧接着继续。',
    "Play-along": "跟音练习",  "Play a piece to the microphone, see each bar": "对着麦克风演奏，查看每一小节", "View": "视图", "Pages": "谱页", "Live": "实时", "Start": "开始", "Stop": "停止", "Start again": "重新开始", "Upbeat": "弱起", "Bar background, pitch and rhythm together:": "小节底色（音准与节奏合计）：", "greener for this take's better bars, redder for its weaker ones, by how good each is": "本次演奏中较好的小节偏绿，较弱的偏红，并按各小节本身的好坏调整", "Updating…": "正在更新…", "Update progress": "更新进度", "Double stop:": "双音：", "Chord:": "和弦：", "Analysing…": "正在分析…", "Microphone level": "麦克风音量", "Headphones only: the microphone is on.": "请用耳机：麦克风已打开。", "No sound: the microphone is on.": "静音：麦克风已打开。", "The microphone can not hear the violin.": "麦克风听不到琴声。", "The microphone is not available.": "无法使用麦克风。", "The microphone is blocked.": "麦克风被阻止了。", "10–25 ¢ off": "偏差 10–25 音分", "more than 25 ¢ off": "偏差超过 25 音分", "timing off by more than 25 ms": "节奏偏差超过 25 毫秒", "not assessed": "未评估", "within 10 ¢": "偏差 10 音分以内", "Show": "显示", "Zoom in": "放大", "Zoom out": "缩小", "Shadow note head, pitch (higher = sharp, lower = flat):": "影子音符的符头（音准，偏高在上、偏低在下）：", "Shadow note stem, timing (moved left = early, right = late; longer stem = held too long, shorter = cut short):": "影子音符的符干（节奏：左移偏早、右移偏晚；符干变长＝拉得太长，变短＝太短）：", "grey note: missed or not assessed": "灰色音符：漏掉或未评估", "Finger in place.": "手指位置正确。", "← scroll": "← 琴头", "bridge →": "琴马 →", "Fingerboard": "指板", "in tune": "音准合格", "on time": "节奏合格", "Pitch": "音准", "Timing": "节奏", "Rhythm": "节奏", "Both": "两者", "red head beside it: the note you played instead": "旁边的红色音符：实际拉出的音", "Not heard.": "没有听到这个音。", "Turn sideways": "横屏使用", "Half position": "半把位", "Dotted: half as long again": "附点：时值再加一半", "Rest": "休止符", "Above the fingerboard shown: heard, not lit.": "高于所显示的指板：只播放声音，不点亮。", "Triplet: three in the time of two": "三连音：三个音占两个音的时值", "The tuner also works with the phone on its side: the gauge and the strings on one screen. Tap here for how.": "手机横过来也能调音：仪表和琴弦在同一屏上。点这里看怎么做。", "Search": "搜索", "Type a word such as slur, forte or repeat to find a symbol.": "输入关键词，如连线、强或反复，即可找到符号。", "Tap a symbol": "点一个符号", "Tap or hold any symbol for a card: what it means and how to play it on the violin.": "点按或长按任意符号，会弹出卡片：它的含义以及在小提琴上怎么拉。", "Grouped by kind": "按类别分组", "Notes, bowing, accidentals, rests, dynamics, ornaments, repeats and more. Scroll down to browse them all.": "音符、弓法、变音记号、休止符、力度、装饰音、反复记号等。向下滚动即可浏览全部。", "Turn your phone sideways: the gauge and the strings fit on one screen. If it stays upright, switch off rotation lock.": "把手机横过来：仪表和琴弦在同一屏上。如果屏幕不转，请关闭竖排方向锁定。", "Trill: pitch not measured.": "颤音：不评估音准。", "Not recorded.": "没有录到。", "Double stop: not assessed.": "双音：未评估。", "Note colour, pitch:": "音符颜色（音准）：", "Background, timing:": "背景（节奏）：", "within 1/10 of a beat (40–120 ms)": "误差在 1/10 拍以内（40–120 毫秒）", "1/10–1/5 of a beat off (90–240 ms)": "误差 1/10–1/5 拍（90–240 毫秒）", "more than 1/5 of a beat off (past 240 ms)": "误差超过 1/5 拍（240 毫秒以上）", "missed or not assessed": "漏掉或未评估", "Tap a note to practise its bar in the MIDI player.": "点一个音，到 MIDI 播放器里练习它所在的小节。", "The five worst bars": "最需要练习的五个小节", "Tap a bar to practise it in the MIDI player.": "点一个小节，到 MIDI 播放器里练习它。", "Use headphones": "请使用耳机", "The microphone is on for the whole take. With the phone on speaker, any reference or click the app plays reaches it and is scored as your own playing. Put on headphones, or start without sound.": "整段录音期间麦克风一直开着。如果用外放，应用发出的参考音或节拍都会被录进去，并当成你拉的内容评分。请戴上耳机，或选择静音开始。", "I’m using headphones — start": "已戴耳机，开始", "I'm using headphones — start": "已戴耳机，开始", "Start without sound": "静音开始", "Nothing was recorded.": "没有录到内容。", "Measured against Equal temperament.": "按平均律计算。", "Measured against Just intonation.": "按纯律计算。", "Measured against Pythagorean tuning.": "按五度相生律计算。",
    'Intonation': '律制', 'Equal': '平均律', 'Just': '纯律', 'Pythagorean': '五度相生律',
    'Tap': '点拍', 'Slower': '减慢', 'Faster': '加快', 'Time signature': '拍号', 'Beats per bar': '每小节拍数',
    'Note value': '音符时值', 'Tempo': '速度', 'Start': '开始', 'Stop': '停止',
    'Beats. Tap a beat to change its accent.': '节拍。点按某一拍可更改其重音。',
    'Largo': '广板', 'Larghetto': '小广板', 'Adagio': '柔板', 'Andante': '行板', 'Moderato': '中板',
    'Allegro': '快板', 'Vivace': '活泼的快板', 'Presto': '急板', 'Prestissimo': '最急板',
    /* tuner */
    'Violin tuner': '小提琴调音器', 'Tuner settings': '调音器设置', 'Mode': '模式',
    'Violin': '小提琴', 'Chromatic': '半音阶', 'Start tuning': '开始调音',
    'Heard': '检测', 'Target': '目标', 'Offset': '偏差',
    'Pitch gauge from minus 50 to plus 50 cents': '音准表盘，从 −50 到 +50 音分',
    'Press Start tuning, then bow an open string and hold it.': '点“开始调音”，然后拉一根空弦并保持。',
    'Reference tones': '参考音',
    'Tap a string to hear its pitch. Tap again to stop. Match it by ear, or tune against the gauge.': '点击琴弦听其音高，再点一次停止。可凭耳朵对音，也可对照表盘调音。',
    'Tuning notes': '调音要点',
    'Go A, D, G, E': '按 A、D、G、E 的顺序',
    'Set the A first from the reference tone or a fork, then work through D, G and E. Each step leaves the earlier strings closer to where they were.': '先用参考音或音叉定好 A 弦，再依次调 D、G、E 弦。每一步都会让先前的琴弦更接近原来的位置。',
    'Fine tuners or pegs': '微调器还是弦轴',
    'Fine tuners handle moves of a few cents. Pegs do the big changes, and they should turn slowly.': '微调器用于调整几个音分的小幅偏差；大幅调整要用弦轴，并且要慢慢转动。',
    'Pluck, then bow': '先拨弦，再拉弓',
    'A plucked string gives a cleaner first reading. Bow it once you are close to check that the pitch holds.': '拨弦能让第一次读数更清晰。接近目标音高后再拉弓，检查音高是否稳定。',
    'Mind the room': '留意环境',
    'Temperature moves pitch. Re-check after bringing the violin in from the cold. New strings keep stretching, so retune a few times.': '温度会影响音高。把琴从寒冷环境带进室内后请重新检查。新弦会持续拉伸，需要多调几次。',
    'Requesting microphone…': '正在请求麦克风权限…',
    'Microphone was not enabled. Press Start tuning to try again, or allow it in your browser site settings.': '麦克风未启用。请点“开始调音”重试，或在浏览器的网站设置中允许使用麦克风。',
    'Microphone access was blocked. Allow it in your browser site settings and try again, or tune by ear with the reference tones below.': '麦克风访问被阻止。请在浏览器的网站设置中允许后重试，或使用下方参考音凭听觉调音。',
    'Mac / PC': 'Mac / PC',
    'Open this page in Chrome or Edge.': '用 Chrome 或 Edge 打开此页面。',
    'Click the install icon at the right end of the address bar.': '点击地址栏右端的安装图标。',
    'Click Install to confirm.': '点击“安装”确认。',
    'Open it from its new icon once while you have internet.': '在有网络时，从新图标打开一次。',
    'No install icon? Open the browser menu and choose Install Violin Toolkit. In Safari on a Mac, use File, then Add to Dock. Firefox cannot install apps, but the page still opens offline in a browser tab after one visit.': '没有安装图标？打开浏览器菜单，选择“安装小提琴工具箱”。在 Mac 的 Safari 中，请使用“文件”→“添加到 Dock”。Firefox 无法安装应用，但访问一次后，页面仍可在浏览器标签页中离线打开。',
    'Offline': '离线使用', 'Use offline on your phone or tablet': '在手机或平板上离线使用', 'Use offline': '离线使用',
    'iPhone / iPad': 'iPhone / iPad', 'Android': 'Android',
    'Open this page in Safari.': '用 Safari 打开此页面。',
    'Install the app from the App Store: it carries the whole toolkit and works offline from the start.': '从 App Store 安装应用：整个工具箱都在应用里，从一开始就能离线使用。', 'Get it on the App Store': '在 App Store 下载', 'Free, for iPhone and iPad with iOS 16 or later.': '免费，适用于 iOS 16 或更高版本的 iPhone 和 iPad（中国区 iOS 应用商店还未上线）。', 'Or add the website to your Home Screen from Safari:': '也可以用 Safari 把网站添加到主屏幕：',
    'Tap the Share button.': '点按“分享”按钮。',
    'Scroll down and tap Add to Home Screen.': '向下滑动，点按“添加到主屏幕”。',
    'Keep Open as Web App switched on, then tap Add.': '保持“作为网页 App 打开”开启，然后点按“添加”。',
    'Open it from the new Home Screen icon once while you have internet.': '在有网络时，从主屏幕新图标打开一次。',
    'Open this page in Chrome.': '用 Chrome 打开此页面。',
    'Tap the menu button.': '点按菜单按钮。',
    'Tap Install app, or Add to Home screen.': '点按“安装应用”或“添加到主屏幕”。',
    'Tap Install to confirm.': '点按“安装”确认。',
    'Open it from the new icon once while you have internet.': '在有网络时，从新图标打开一次。',
    'After the first visit, it also works offline.': '第一次访问后，离线也能使用。',
    'Help': '帮助', 'Show tips again': '再次显示提示', 'Skip': '跳过', 'Next': '下一步', 'Got it': '知道了',
    'Tap here, then bow or pluck an open string. The tuner listens through the microphone.': '点这里，然后拉奏或拨一根空弦。调音器会通过麦克风听音。',
    'Read the needle': '看指针', 'In the middle and green means in tune. Left of centre is flat, right is sharp.': '指针在中间并变绿表示音准。偏左是偏低，偏右是偏高。',
    'Hear a string': '听空弦音', 'Tap a string name on the scroll to play its pitch. Tap it again to stop.': '点琴头上的弦名播放它的音高，再点一次停止。',
    'Violin or Chromatic': '小提琴或半音阶', 'Violin finds the nearest open string. Chromatic shows any note you play.': '小提琴模式找最接近的空弦；半音阶模式显示你拉的任何音。',
    'Press and hold a note': '按住一个音', 'Hold for a steady tone': '长按得到持续音', 'Choose a key': '选择调',
    'Pick a tune': '选择乐曲', 'Install the Android app: it carries the whole toolkit and works offline from the start.': '安装安卓应用：整个工具箱都在应用里，从一开始就能离线使用。', 'If the app won’t install, add the website from Chrome instead:': '如果应用装不上，可以改用 Chrome 把网站添加到主屏幕：', 'Download the Android app (APK)': '下载安卓应用（APK）', 'Android will ask you to allow installs from your browser (Install unknown apps). Then open the downloaded file and tap Install.': '安卓会请你允许从浏览器安装应用（“安装未知应用”）。然后打开下载的文件，点“安装”。', 'Practice time': '练习时间', 'Today': '今天', 'Last 7 days': '最近 7 天', 'Days practised': '练习天数', 'Total time': '总练习时间',
    'Key list': '调列表', 'Folded': '收起', 'All keys': '全部显示', 'Positions': '把位', 'Example: F on the E string, in C major': '例子：C 大调里 E 弦上的 F',
    'In tune': '音准正确', 'Too sharp': '偏高', 'Too flat': '偏低',
    'Start and set the tempo': '开始并设置速度', 'Tap the middle to start or stop. Drag around the dial to change the speed.': '点中间开始或停止，沿着转盘拖动改变速度。',
    'Tap the top number to change the beats per bar, and the bottom number to change the note value.': '点上面的数字改变每小节拍数，点下面的数字改变音符时值。',
    'Accents': '重音', 'Tap a beat to change how loudly it clicks: accent, medium, normal or muted.': '点一个拍子改变它的音量：重音、中、普通或静音。',
    'Tap tempo': '点拍定速', 'Tap in time a few times to set the tempo from your own beat.': '按你的节奏点几下，就能按你的拍子设定速度。',
    'Support': '支持', 'Note names': '音符名称', 'Tuning pitch (A4)': '标准音高 (A4)', 'Tuning pitch': '标准音高', 'Pitch names': '音名', 'Solfège': '唱名',
    'Buy me a coffee': '请我喝杯咖啡',
    'Like this app?': '喜欢这个应用？', 'Star on GitHub': '在 GitHub 上点个星',
    'QR code for buymeacoffee.com/trinks': 'buymeacoffee.com/trinks 二维码',
    'Listening… bow an open string and hold it.': '聆听中……请拉一根空弦并保持。',
    'Listening. Pluck or bow one string at a time.': '聆听中。请一次只拨或拉一根弦。',
    'Microphone ready. Tap anywhere on the page to start listening.': '麦克风已就绪。点按页面任意位置开始聆听。',
    'The microphone started but audio could not be processed.': '麦克风已启动，但无法处理音频。',
    'Microphone paused while a reference tone plays.': '播放参考音时麦克风已暂停。',
    'In tune.': '音准正确。',
    'Step 1 of 4: tune the A string first.': '第 1 步（共 4 步）：先调 A 弦。',
    'All four strings are in tune.': '四根弦都调好了。',
    'Tuning order': '调弦顺序',
    'Flat. Raise the pitch.': '偏低。请升高音高。',
    'Sharp. Lower the pitch.': '偏高。请降低音高。',
    /* String Tracker (2026-12-05); text built in strings.js has its own two-language table there */
      'Get the iPhone app': '下载 iPhone 应用', 'Get the iPad app': '下载 iPad 应用',
    'How long strings last': '琴弦能用多久', 'Synthetic core': '合成芯', 'Steel core': '钢芯', 'Gut core': '羊肠芯', 'The E string:': 'E 弦：',
    '(for example Thomastik Dominant, Pirastro Evah Pirazzi): the most popular strings for intermediate and advanced players. The G, D and A have a synthetic core (such as nylon or Perlon) wound with aluminium, silver or hydronalium, for a warm, rich tone. Usually 3–6 months of regular playing before they lose their brilliance.': '（例如 Thomastik Dominant、Pirastro Evah Pirazzi）：中高级演奏者最常用的琴弦。G、D、A 弦为合成纤维芯（如尼龙或 Perlon），外缠铝、银或 hydronalium 合金，音色温暖丰富。经常演奏的话，一般 3–6 个月后就不再明亮。',
    '(for example D’Addario Prelude, Pirastro Chromcor): common for beginners and school instruments. Very durable and little affected by humidity, often 6–12 months (except the E string).': '（例如 D’Addario Prelude、Pirastro Chromcor）：初学者和学校用琴常用。非常耐用，不太受湿度影响，通常能用 6–12 个月（E 弦除外）。',
    '(for example Pirastro Eudoxa, Oliv): mostly for Baroque and some classical playing. Sensitive to the weather and the quickest to wear, often every 1–3 months.': '（例如 Pirastro Eudoxa、Oliv）：多用于巴洛克和部分古典演奏。对天气敏感，磨损最快，通常每 1–3 个月就要更换。',
    'in every set, synthetic and gut ones too, the E is solid steel, sometimes plated with tin, aluminium, gold or platinum to change the tone and stop whistling. A synthetic or gut core is too thick and weak for the high E’s tension. The thin E wears out and starts to whistle sooner: many violinists keep a spare in the case and change it twice as often as the G, D and A strings.': '每一套琴弦（包括合成芯和羊肠芯的）中的 E 弦都是实心钢弦，有时镀锡、铝、金或铂，用来改变音色、防止啸音。合成芯或羊肠芯太粗、强度不够，承受不了高音 E 弦的张力。细的 E 弦磨损更快，也更早出现啸音：很多小提琴手会在琴盒里备一根，更换频率是 G、D、A 弦的两倍。',
    'Strings wear in two ways: from playing (bow friction, finger pressure, sweat) and from age (the metal oxidises and the string tires under tension). Even strings that are rarely played lose their spring in the end. A set lasts roughly 120–300 hours of playing.': '琴弦的磨损来自两方面：演奏（弓的摩擦、手指压力、汗水）和时间（金属氧化、长期受张力而疲劳）。即使很少演奏，琴弦最终也会失去弹性。一套琴弦大约能演奏 120–300 小时。',
    'Practice a week': '每周练习', 'About a month': '每月约', 'Change every': '更换周期',
    '1–2 hours': '1–2 小时', '4–8 hours': '4–8 小时', '9–12 months': '9–12 个月', '3–5 hours': '3–5 小时', '12–20 hours': '12–20 小时', '6–9 months': '6–9 个月',
    '7–10 hours': '7–10 小时', '30–40 hours': '30–40 小时', '3–5 months': '3–5 个月', '15+ hours': '15 小时以上', '60+ hours': '60 小时以上', '1–3 months': '1–3 个月',
    'Little playing: age and tension wear the strings out before the hours add up. More playing: the windings flatten under your fingers and the tone dulls sooner.': '练得少：在累计足够的演奏时长之前，时间和张力就已让琴弦老化。练得多：缠绕层会在手指下被压平，音色更快变闷。',
    'The app combines both: each string’s type sets its shortest and longest time (steel when the type isn’t known), and your practice decides where in between. A dull or harsh tone, strings that won’t stay in tune, or fraying mean it’s time, whatever the date. This is a guide from string shops’ and teachers’ experience; string makers give no fixed rule.': '本应用把两者结合起来：每根弦的类型决定最短和最长使用时间（类型不明时按钢芯计），你的练习量决定落在其中哪里。不论日期，只要音色发闷或刺耳、总是跑音或琴弦起毛，就该换了。这是根据琴弦店和老师经验的参考；琴弦厂商没有固定规定。', 
 'Practice time is the time the tuner, metronome or another tool is running, the same as Settings › Practice time. The more you practise, the more the due date follows your own playing.': '练习时间是调音器、节拍器或其他工具运行的时间，与“设置 › 练习时间”相同。练得越多，预计换弦日期就越贴合你自己的练习。', 
    'A guide only: your ear and your teacher come first.': '仅供参考：请以你的耳朵和老师的意见为准。', 'Practice': '练习',
    'Average a day (last 28 days)': '日均（最近 28 天）', 'Show more': '显示更多',
    'Everything here stays on this device.': '这里的所有数据只保存在本设备上。', 'Save': '保存'
  };
  /* the same English word means different things in different places */
  var CTX = [
    ['#posbar', P],
    ['#labels', { '1st': '一', '2nd': '二', '3rd': '三', '4th': '四', 'finger': '指', '1st finger': '一指', '2nd finger': '二指', '3rd finger': '三指', '4th finger': '四指',
                  'open': '空弦', 'above': '高于', 'below': '低于', 'harm.': '泛音', 'octave': '八度' }],
    ['#ttl-strings, .launch-btn[data-view="strings"], .tab[data-view="strings"]', { 'Strings': '琴弦' }]   /* the String Tracker; elsewhere Strings = 弦号 */
  ];
  var Q = { major: '大调', minor: '小调' };
  var T = { Equal: '平均律', Just: '纯律', 'Pyth.': '五度' };   /* Settings > Intonation, in the fingerboard subtitle; 五度 is short so it keeps one line (Settings says 五度相生律) */
  var SW = { sharp: '升号', sharps: '升号', flat: '降号', flats: '降号' };
  function words(w) {
    if (DICT[w]) return DICT[w];
    var m = /^(\d) (sharps?|flats?)$/.exec(w);
    return m ? m[1] + '个' + SW[m[2]] : null;
  }
  function pcPart(s) {
    if (DICT[s]) return DICT[s];
    var m = /^(\d+)¢ (sharp|flat)$/.exec(s);
    return m ? (m[2] === 'sharp' ? '偏高 ' : '偏低 ') + m[1] + '¢' : s;
  }
  var RX = [
    [/^Bar (\S+) · (.+)$/, function (m, n, x) { return '第 ' + n + ' 小节 · ' + x; }],   /* Play-along's note card */
    [/^Pitch: in tune \(([+−]\d+) ¢\)$/, function (m, v) { return '音准：准（' + v + ' 音分）'; }],
    [/^Pitch: (\d+) ¢ (high|low)$/, function (m, v, d) { return '音准：偏' + (d === 'high' ? '高 ' : '低 ') + v + ' 音分'; }],
    [/^Vibrato range: (\d+) ¢$/, function (m, v) { return '揉弦幅度：' + v + ' 音分'; }],
    [/^(Start|End): on time \(([+−]\d+) ms, within (\d+) ms\)$/, function (m, w, v, k) { return (w === 'Start' ? '起音' : '收音') + '：准时（' + v + ' 毫秒，' + k + ' 毫秒以内）'; }],
    [/^(Start|End): (\d+) ms (late|early)$/, function (m, w, v, d) { return (w === 'Start' ? '起音' : '收音') + '：' + (d === 'late' ? '晚了 ' : '早了 ') + v + ' 毫秒'; }],
    [/^Played (\S+) instead of (\S+) \(([+−])(\d+) ¢\)$/, function (m, p, w, sg, v) { return '拉成了 ' + p + '（应为 ' + w + '，偏' + (sg === '+' ? '高 ' : '低 ') + v + ' 音分）'; }],
    [/^(Pitch|Timing|Rhythm): ([\d%, ]+)$/, function (m, w, v) { return (w === 'Pitch' ? '音准' : '节奏') + '：' + v; }],   /* the result bars' labels (Hermes F88) */
    [/^The ([GDAE]) string is in tune\. Step (\d) of 4: now tune the ([GDAE]) string\.$/, function (m, a, n, st) { return a + ' 弦调好了。第 ' + n + ' 步（共 4 步）：现在调 ' + st + ' 弦。'; }],
    [/^Step (\d) of 4: now tune the ([GDAE]) string\.$/, function (m, n, st) { return '第 ' + n + ' 步（共 4 步）：现在调 ' + st + ' 弦。'; }],   /* the tuner's guided order */
    [/^That's the ([GDAE]) string\. Tune the ([GDAE]) string now\.$/, function (m, h, st) { return '这是 ' + h + ' 弦。现在请调 ' + st + ' 弦。'; }],
    [/^Open string: tune the ([GDAE]) string (up|down) by (\d+) ¢\.$/, function (m, st, d, v) { return '空弦：把 ' + st + ' 弦调' + (d === 'up' ? '高 ' : '低 ') + v + ' 音分。'; }],
    [/^Finger about ([\d.]+) mm too close to the (bridge|scroll)\.$/, function (m, v, w) { return '手指离' + (w === 'bridge' ? '琴马' : '琴头') + '近了约 ' + v + ' 毫米。'; }],
    [/^(\d+)(?:st|nd|rd|th) time$/, function (m, n) { return '第 ' + n + ' 遍'; }],
    [/^Bar (\S+)$/, function (m, n) { return '第 ' + n + ' 小节'; }],
    [/^([GDAE]) string, finger (\d)$/, function (m, st, f) { return st + ' 弦，' + f + ' 指'; }],   /* Fingerings' note card */
    [/^Open ([GDAE]) string$/, function (m, st) { return st + ' 弦空弦'; }],
    [/^(\d+)(?:st|nd|rd|th) position$/, function (m, n) { return '第 ' + n + ' 把位'; }],
    [/^Lasts (\S+) beats \(crotchets\)$/, function (m, v) { return '时值 ' + v + ' 拍（四分音符）'; }],   /* Fingerings' card: a value with no Symbols card (Hermes F138) */
    [/^(\d+) notes in the time of (\d+)$/, function (m, a, b) { return a + ' 连音：' + a + ' 个音占 ' + b + ' 个音的时值'; }],
    [/^Double stop with (.+)$/, function (m, x) { return '双音，另一音 ' + x; }],
    [/^(\S+): in tune \(([+−]\d+) ¢\)$/, function (m, n, c) { return n + '：音准合格（' + c + ' 音分）'; }],
    [/^(\S+): (\d+) ¢ (high|low)$/, function (m, n, c, d) { return n + '：' + (d === 'high' ? '偏高 ' : '偏低 ') + c + ' 音分'; }],
    [/^(\S+): not measured$/, function (m, n) { return n + '：未测到'; }],
    [/^(Double stop|Chord): started too far from its place for the pitch to be measured\.$/, function (m, w) { return (w === 'Chord' ? '和弦' : '双音') + '：起音离应有位置太远，未测音准。'; }],
    [/^Chord: pitch not measured \((\d+) notes at once\)\.$/, function (m, n) { return '和弦：音准未测（' + n + ' 个音同时发声）。'; }],
    [/^Chord: measured on (\S+)\.$/, function (m, n) { return '和弦：按 ' + n + ' 评判。'; }],
    [/^Double stop: pitch not measured \(two notes at once\)\.$/, function () { return '双音：音准未测（两个音同时发声）。'; }],
    [/^Double stop: measured on (\S+)\.$/, function (m, n) { return '双音：按 ' + n + ' 评判。'; }],   /* Play-along (跟音练习) */
    [/^Page (\d+) of (\d+)$/, function (m, a, b) { return '第 ' + a + ' 页，共 ' + b + ' 页'; }],
    [/^Only bar (\S+) of (\S+) was recorded\.$/, function (m, a, n) { return '只录到第 ' + a + ' 小节（共 ' + n + ' 小节）。'; }],
    [/^Only the upbeat to bar (\S+) of (\S+) was recorded\.$/, function (m, b, n) { return '只录到弱起至第 ' + b + ' 小节（共 ' + n + ' 小节）。'; }],
    [/^Only the upbeat was recorded\.$/, function () { return '只录到弱起小节。'; }],
    [/^Only bars (\S+)–(\S+) of (\S+) were recorded\.$/, function (m, a, b, n) { return '只录到第 ' + a + '–' + b + ' 小节（共 ' + n + ' 小节）。'; }],
    [/^Pitch: (\d+) % of notes within 10 ¢$/, function (m, n) { return '音准：' + n + '% 的音在 10 音分以内'; }],
    [/^Timing: (\d+) % within 25 ms$/, function (m, n) { return '节奏：' + n + '% 的音在 25 毫秒以内'; }],
    [/^(\d+) missed$/, function (m, n) { return '漏掉 ' + n + ' 个音'; }],
    [/^(\d+) extra$/, function (m, n) { return '多出 ' + n + ' 个音'; }],
    [/^Bar (\S+): (\d+) ¢(?: \((.+) ¢\))?$/, function (m, n, c, w) { return '第 ' + n + ' 小节：' + c + ' 音分' + (w ? '（' + w + ' 音分）' : ''); }],
    [/^(Part|Channel) (\d+)$/, function (m, w, n) { return (w === 'Part' ? '第 ' + n + ' 声部' : '第 ' + n + ' 通道'); }],
    [/^Practised on (\d+) days?$/, function (m, n) { return '已练习 ' + n + ' 天'; }],
    [/^(\d+) days?$/, function (m, n) { return n + ' 天'; }],
    [/^(\d+) min$/, function (m, n) { return n + ' 分钟'; }],
    [/^<1 min$/, function () { return '<1 分钟'; }],
    [/^(\d+) h$/, function (m, h) { return h + ' 小时'; }],
    [/^(\d+) h (\d+) min$/, function (m, h, n) { return h + '\u00a0小时 ' + n + '\u00a0分'; }],   /* each number stays with its unit when a narrow box wraps (Hermes F24) */
    [/^Version ([\d.]+(?:-test)?)$/, function (m, v) { return '版本 ' + v; }],
    [/^Last updated (\d{4}-\d{2}-\d{2})$/, function (m, d) { return '最后更新：' + d; }],
    [/^Accepted (\d{4}-\d{2}-\d{2})$/, function (m, d) { return '已同意：' + d; }],
    [/^Version ([\d.]+(?:-test)?) is ready\. Update now\?$/, function (m, v) { return '版本 ' + v + ' 已推出，现在更新吗？'; }],
    [/^Version ([\d.]+) is available\. Download the new Android app from the website to update\.$/, function (m, v) { return '版本 ' + v + ' 已推出。请从网站下载新的安卓应用来更新。'; }],
    [/^Version ([\d.]+) available$/, function (m, v) { return '有新版本 ' + v; }],
    [/^Version ([\d.]+) is available\.$/, function (m, v) { return '版本 ' + v + ' 已推出。'; }],
    [/^You are using version ([\d.]+), which is no longer supported\. Please update to version ([\d.]+) before using this app\.$/, function (m, a, b) { return '你正在使用的版本 ' + a + ' 已不再受支持。请先更新到版本 ' + b + '，再使用本应用。'; }],
    [/^You are using version ([\d.]+), which is no longer supported\. Download version ([\d.]+) from the website and install it before using this app\.$/, function (m, a, b) { return '你正在使用的版本 ' + a + ' 已不再受支持。请先从网站下载版本 ' + b + ' 并安装，再使用本应用。'; }],
    [/^(\d+) notes? (?:is|are) below the violin’s G string and left out\.(?: (\d+) notes? (?:is|are) above the fingerboard shown: heard, not lit\.)?$/, function (m, a, b) { return a + ' 个音低于小提琴的 G 弦，已略去。' + (b ? b + ' 个音高于所显示的指板：只播放声音，不点亮。' : ''); }],
    [/^(\d+) notes? (?:is|are) above the fingerboard shown: heard, not lit\.$/, function (m, b) { return b + ' 个音高于所显示的指板：只播放声音，不点亮。'; }],
    [/^Version ([\d.]+)$/, function (m, v) { return '版本 ' + v; }],
    [/^Updating to ([\d.]+)…$/, function (m, v) { return '正在更新到 ' + v + '…'; }],
    [/^(.+)[ \u00a0](major|minor) · (?:(Equal|Just|Pyth\.) · )?(1st|2nd|3rd)[ \u00a0]position$/, function (m, k, q, t, p) { return k + Q[q] + ' · ' + (t ? T[t] + ' · ' : '') + P[p]; }],
    [/^(.+)[ \u00a0](major|minor) · (Equal|Just|Pyth\.)(?: · (.+))?$/, function (m, k, q, t, s) { return k + Q[q] + ' · ' + T[t] + (s ? ' · ' + s.split(' · ').map(pcPart).join(' · ') : ''); }],   /* Pitch Check: key · intonation · status */
    [/^(.+) (major|minor) · (no ♯ or ♭|\d sharps?|\d flats?)$/, function (m, k, q, w) { return k + Q[q] + ' · ' + words(w); }],
    [/^(.+) (major|minor): (.+)$/, function (m, k, q, w) { return k + Q[q] + '：' + (words(w) || w); }],
    [/^(\S+) (major|minor)$/, function (m, k, q) { return k + Q[q]; }],
    [/^Beat (\d+), (muted|normal|medium|accent)\. Tap to change\.$/, function (m, n, l) { return '第' + n + '拍，' + { muted: '静音', normal: '普通', medium: '中强', accent: '重音' }[l] + '。点按切换。'; }],
    [/^([GDAE]) string, (.+?)( natural harmonic)?, ([\d.]+) hertz\. Hold to play\.$/, function (m, s, n, h, f) { return s + '弦，' + n + (h ? '（自然泛音）' : '') + '，' + f + ' 赫兹。按住发声。'; }],
    [/^([GDAE]) string, ([\d.]+ Hz)(, playing)?$/, function (m, s, f, p) { return s + '弦，' + f + (p ? '，正在播放' : ''); }],
    [/^([GDAE]) string · (\d)(?:st|nd|rd|th)$/, function (m, s, n) { return s + '弦 · 第' + n + '弦'; }],
    [/^(Flat|Sharp) by ([\d.]+) cents\. (Raise|Lower) the pitch( with the fine tuner)?\.$/, function (m, d, a, r, f) { return (d === 'Flat' ? '偏低' : '偏高') + ' ' + a + ' 音分。请' + (r === 'Raise' ? '升高' : '降低') + '音高' + (f ? '（可用微调器）' : '') + '。'; }],
    [/^Open strings at A4 = (\d+) Hz: (.+) Hz\. 100 cents make a semitone; within 5 cents counts as in tune \(light green\), within 3 is spot on \(dark green\)\.$/, function (m, a, b) { return '空弦音高（A4 = ' + a + ' Hz）：' + b + ' Hz。100 音分为一个半音；误差在 5 音分以内视为音准正确（浅绿），3 音分以内为非常准（深绿）。'; }],
    [/^In tune \(within 5 cents\)\. A touch (higher|lower) for dark green\.$/, function (m, d) { return '音准正确（5 音分以内）。再调' + (d === 'higher' ? '高' : '低') + '一点点就是深绿。'; }]
  ];

  var lang = 'en';
  try { var sv = localStorage.getItem('violin-lang'); if (sv === 'zh' || sv === 'en') lang = sv; } catch (e) {}
  if (window.HASH_LANG) { lang = window.HASH_LANG; try { localStorage.setItem('violin-lang', lang); } catch (e) {} }

  var names = 'letter';
  try { var sn = localStorage.getItem('violin-names'); if (sn === 'solfege' || sn === 'letter') names = sn; } catch (e) {}
  if (window.HASH_NAMES) { names = window.HASH_NAMES; try { localStorage.setItem('violin-names', names); } catch (e) {} }
  var SOL = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  var ART = /^(major|minor|string|strings|first|and|or|then|natural|to|from|is|at|with|on|off)$/;
  function sol(s) {
    return s.replace(/(^|[^A-Za-z0-9])([A-G])([\u266f\u266d]?)(\d{0,2})(?![A-Za-z0-9])(?=([ \u00a0]+[a-z]+)?)/g, function (m, pre, L, acc, oct, tail, off, whole) {
      if (L === 'A' && !acc && !oct) {
        var w = /^[ \u00a0]+([a-z]+)/.exec(whole.slice(off + m.length));
        if (w && !ART.test(w[1])) return m;
      }
      return pre + SOL[L] + acc + oct;
    }).replace(/(^|[^A-Za-z0-9])([a-g])([\u266f\u266d]?)(?=$|[ \u00a0]+minor\b|小调)/g, function (m, pre, l, acc) {
      /* a minor key in lower case (e, f♯, "e minor", e小调): lower-case solfège */
      return pre + SOL[l.toUpperCase()].toLowerCase() + acc;
    });
  }
  function lookup(core, el) {
    var i, c;
    if (el && el.closest) {
      for (i = 0; i < CTX.length; i++) {
        c = CTX[i];
        if (Object.prototype.hasOwnProperty.call(c[1], core) && el.closest(c[0])) return c[1][core];
      }
    }
    if (Object.prototype.hasOwnProperty.call(DICT, core)) return DICT[core];
    for (i = 0; i < RX.length; i++) {
      var m = RX[i][0].exec(core);
      if (m) return RX[i][1].apply(null, m);
    }
    return null;
  }
  /* English ordinals: raise and shrink the suffix (1st, 2nd, 3rd, 4th) with superscript letters */
  var SUP = { s: '\u02e2', t: '\u1d57', n: '\u207f', d: '\u1d48', r: '\u02b3', h: '\u02b0' };
  function ord(s) {
    return s.replace(/(\d)(st|nd|rd|th)\b/g, function (m, d, x) { return d + x.replace(/./g, function (c) { return SUP[c]; }); });
  }
  function tr(s, el, isAttr) {
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    if (!m[2]) return null;
    var ov = CT[lang], out = ov && Object.prototype.hasOwnProperty.call(ov, m[2]) ? ov[m[2]] : lang === 'zh' ? lookup(m[2], el) : null;   /* content updates first (src/content.js) */
    if (out == null) out = m[2];
    if (names === 'solfege') out = sol(out);
    if (lang === 'en' && !isAttr) out = ord(out);
    if (out === m[2]) return null;
    return (/^[（，。：；、！？]/.test(out) ? '' : m[1]) + out + (/[（）。，：；！？]$/.test(out) ? '' : m[3]);   /* no space next to full-width punctuation (zh) */
  }
  function active() { return true; }
  var CT = (window.VTContent && window.VTContent.text) || {};   /* text replacements from content updates: { en: {English: new}, zh: {English: 中文} } */

  /* Copy keys (Trix, 2026-12-12; src/content.js, src/content/copy.json): an element with data-vt="vt.…" gets its own
     text from the key, data-vt-aria / -title / -ph / -label its attributes, in the current language (a content update's
     override first). The English→DICT path never handles a keyed node. If a script writes other text into a keyed
     element, that node goes the old way and is counted (VTCopy.stray; the test build logs it). */
  var VC = window.VTCopy, SLOT = { 'aria-label': 'data-vt-aria', title: 'data-vt-title', placeholder: 'data-vt-ph', 'data-label': 'data-vt-label' };
  function keyOf(el, a) {
    var k = el && el.getAttribute && el.getAttribute(a);
    if (!k || !VC) return null;
    var v = el.getAttribute(a + '-v'), vars = null;
    if (v) { try { vars = JSON.parse(v); } catch (e) {} }
    return { k: k, vars: vars };
  }
  function keyedNode(n) {   /* the element's first text child with words is its keyed text */
    var el = n.parentNode;
    if (!el || !el.hasAttribute || !el.hasAttribute('data-vt')) return false;
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return c === n;
    return false;
  }
  function keyed(base, kv, isAttr) {   /* the keyed text, or undefined when base is not this key's English */
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(base), core = m[2];
    if (!VC.has(kv.k)) { VC.t(kv.k); return undefined; }   /* missing: throws in the test build, logs in production */
    if (core !== VC.t(kv.k, kv.vars, 'en') && core !== VC.en(kv.k)) {
      VC.stray = (VC.stray || 0) + 1;
      if (VC.test) try { console.log('copy: keyed text changed by script ' + kv.k + ': ' + core); } catch (e) {}
      return undefined;
    }
    var out = VC.t(kv.k, kv.vars, lang);
    if (names === 'solfege') out = sol(out);
    if (lang === 'en' && !isAttr) out = ord(out);
    return out === core ? null : m[1] + out + m[3];
  }
  var textRec = new WeakMap(), attrRec = new WeakMap();
  function doText(n) {
    if (n.parentNode && n.parentNode.closest && n.parentNode.closest('[translate="no"]')) return;
    var rec = textRec.get(n), v = n.nodeValue;
    if (active()) {
      var base = (rec && v === rec.t) ? rec.o : v;
      var kt = keyedNode(n) ? keyed(base, keyOf(n.parentNode, 'data-vt')) : undefined;
      var t = kt !== undefined ? kt : tr(base, n.parentNode);
      if (t != null) { textRec.set(n, { o: base, t: t }); if (t !== v) n.nodeValue = t; }
      else { if (rec && base !== v) n.nodeValue = base; textRec.delete(n); }
    } else if (rec) {
      if (v === rec.t) n.nodeValue = rec.o;
      textRec.delete(n);
    }
  }
  var ATTRS = ['aria-label', 'title', 'data-label', 'placeholder'];
  function doAttr(el, a) {
    var recs = attrRec.get(el) || {}, rec = recs[a], v = el.getAttribute(a);
    if (v == null) { if (rec) { delete recs[a]; } return; }
    if (active()) {
      var base = (rec && v === rec.t) ? rec.o : v;
      var kv = keyOf(el, SLOT[a]), kt = kv ? keyed(base, kv, true) : undefined;
      var t = kt !== undefined ? kt : tr(base, el, true);
      if (t != null) { recs[a] = { o: base, t: t }; attrRec.set(el, recs); if (t !== v) el.setAttribute(a, t); }
      else { if (rec && base !== v) el.setAttribute(a, base); delete recs[a]; }
    } else if (rec) {
      if (v === rec.t) el.setAttribute(a, rec.o);
      delete recs[a];
    }
  }
  function doEl(el) { ATTRS.forEach(function (a) { if (el.hasAttribute && el.hasAttribute(a)) doAttr(el, a); }); }

  function process(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1) return;
    doEl(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 1 && /^(SCRIPT|STYLE)$/.test(n.nodeName)) return NodeFilter.FILTER_REJECT;
        if (n.nodeType === 1 && n.getAttribute('translate') === 'no') return NodeFilter.FILTER_REJECT;   /* Symbols: pizz., f, D.C. stay as printed */
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doEl(n); }
  }

  var busy = false;
  var obs = new MutationObserver(function (list) {
    if (busy) return;
    busy = true;
    list.forEach(function (m) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes' && /^data-vt/.test(m.attributeName)) { doEl(m.target); for (var c = m.target.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) doText(c); }   /* a key set or changed by a script */
      else if (m.type === 'attributes') doAttr(m.target, m.attributeName);
      else m.addedNodes.forEach(process);
    });
    busy = false;
    obs.takeRecords();
  });

  function apply() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = lang === 'zh' ? '小提琴工具箱' : 'Violin Toolkit';
    try { document.dispatchEvent(new Event('i18n')); } catch (e) {}   /* text built in code (the MIDI list's [imported]) rebuilds first, then gets translated */
    busy = true; process(document.body); busy = false; obs.takeRecords();
  }
  window.I18N = {
    t: function (key, vars) { return VC ? VC.t(key, vars, lang) : ''; },   /* a key's text in the current language */
    put: function (el, key, vars, slot) { return VC.put(el, key, vars, slot); },   /* a script-built element addressed by key */
    get lang() { return lang; },
    get names() { return names; },
    setNames: function (n) {
      if (n !== 'letter' && n !== 'solfege') return;
      names = n;
      try { localStorage.setItem('violin-names', n); } catch (e) {}
      apply();
    },
    set: function (l) {
      if (l !== 'zh' && l !== 'en') return;
      lang = l;
      try { localStorage.setItem('violin-lang', l); } catch (e) {}
      apply();
    }
  };
  apply();
  obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(['data-vt', 'data-vt-v', 'data-vt-aria', 'data-vt-aria-v', 'data-vt-title', 'data-vt-title-v', 'data-vt-ph', 'data-vt-ph-v', 'data-vt-label', 'data-vt-label-v']) });
})();
