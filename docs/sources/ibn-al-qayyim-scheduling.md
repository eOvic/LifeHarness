# Ibn al-Qayyim: concrete scheduling and productivity rules for LifeHarness

Research pass on the Arabic texts on shamela.ws, focused on the concrete, schedulable advice (when, how long, how often, in what order). The earlier pass covered attitudes; this one covers timing.

**Method.** Every page cited below was downloaded with curl from `https://shamela.ws/book/<id>/<page>` and saved locally as plain text. Whole books were downloaded and grepped, not sampled. Every quotation was checked by `verify_qayyim.py` (results at the end).

**Editions (shamela ids).**
- 6832 الفوائد (ط العلمية). Note: shamela's per-page `<title>` wrongly says "صيد الخاطر" on some pages. The book index and the page breadcrumb confirm it is الفوائد.
- 158 الداء والدواء = الجواب الكافي (ط دار المعرفة)
- 12029 طريق الهجرتين (ط الدار السلفية)
- 8370 مدارج السالكين (ط الكتاب العربي, 3 vols)
- EXTRA: 21713 زاد المعاد (ت الرسالة الثاني, 5 vols), used only for sleep, waking, exercise, night prayer and family time.
- EXTRA (optional): 6840 مفتاح دار السعادة (ط العلمية, 2 vols)

**How to read the citations.**
- "p." is the printed page shown by shamela, and "ج" is the volume.
- The heading is the section heading shamela shows for that page. Where a new section starts partway down a page, the heading actually in force for the quoted text is given in brackets.
- **Scope** tells you who the rule applies to:
  - *universal*: anyone can use it.
  - *faith-specific*: it is tied to prayer or worship times.
  - *mixed*: a universal principle, but Ibn al-Qayyim's own examples are acts of worship.

---

## A. Sleep: timing, amount, naps

### A1. Sleep early, and make the core sleep about 8 hours. Ideally: first half of the night, plus the last sixth
- **Quote:** «فأعدل النوم وأنفعه نوم نصف الليل الأول، وسدسه الأخير، وهو مقدار ثمان ساعات»
- **Source:** مدارج السالكين ج1 p.457, [فصل المفسد الخامس: كثرة النوم] (shamela page label: فصل منزلة الاعتصام). https://shamela.ws/book/8370/429
- **Scope:** universal. He explicitly grounds it in the physicians: «وهذا أعدل النوم عند الأطباء».
- **Planner:**
  - Default sleep budget is 8 hours.
  - Bedtime is anchored early (the first half of the night).
  - Optional "segmented" mode for users who want night prayer or a quiet night slot: sleep from bedtime to the middle of the night, a waking block of about 1/6 of the night (≈1–1.5 h), then sleep the last sixth until Fajr.
  - Warn if the planned sleep is much more or much less than 8 hours.

### A2. Early-night sleep beats late-night sleep. A midday nap beats a nap at either end of the day
- **Quote:** «ونوم أول الليل أحمد وأنفع من آخره، ونوم وسط النهار أنفع من طرفيه»
- **Source:** مدارج ج1 p.457 (same section as A1). https://shamela.ws/book/8370/429
- **Scope:** universal.
- **Planner:**
  - Score candidate bedtimes: earlier is better.
  - If a nap is scheduled, place it only in the midday window (around Dhuhr). Never place it early-morning or late-afternoon.

### A3. Do not sleep after Fajr. The hour from Fajr to sunrise is "booty time" and the key to the day
- **Quote:** «ومن المكروه عندهم النوم بين صلاة الصبح وطلوع الشمس، فإنه وقت غنيمة … فإنه أول النهار ومفتاحه»
- **Source:** مدارج ج1 p.457. https://shamela.ws/book/8370/429
- **Scope:** mixed. It is anchored to Fajr, but the principle "use the first hour after waking, don't go back to bed" is universal.
- **Planner:**
  - Sleep rule: no sleep block between Fajr and sunrise.
  - Put a high-value block right after Fajr (or right after waking for non-praying users): a peak, morning or "after waking" slot.
  - He says the rest of the day follows from that portion («وينسحب حكم جميعه على حكم تلك الحصة», same page). So this should be a core block that never gets dropped.

### A4. The same rule in Zad al-Ma'ad (EXTRA book): sleeping in the morning (nawmat al-subha) "blocks provision"
- **Quote:** «ونوم الصبحة يمنع الرزق؛ لأن ذلك وقت تطلب فيه الخليقة أرزاقها»
- **Source:** زاد المعاد ج4 p.222, فصل في تدبيره لأمر النوم واليقظة. https://shamela.ws/book/21713/1733
- **Scope:** universal (he gives a medical reason too).
- **Planner:** same as A3. If a user marks "slept after Fajr" often, the weekly review can flag it.

### A5. Daytime naps: only the midday nap (qaylula). Morning and after-Asr naps are the worst (Zad, EXTRA)
- **Quotes:**
  - «وأردؤه نوم أول النهار، وأردأ منه النوم آخره بعد العصر»
  - «فالخلق: نومة الهاجرة، وهي خلق رسول الله صلى الله عليه وسلم. والحرق: نومة الضحى»
- **Source:** زاد المعاد ج4 p.221, فصل في تدبيره لأمر النوم واليقظة. https://shamela.ws/book/21713/1732
- **Scope:** mixed (a Sunna nap, with medical reasoning).
- **Planner:**
  - Optional "qaylula" block, flexible, about 20–40 min, in the hot midday window.
  - Hard rule: never schedule a nap after Asr or in the mid-morning (duha).
  - Note: the book says a long daytime nap is bad in general except the summer midday nap. So make it optional and short.

### A6. Do not sleep between Maghrib and Isha
- **Quote:** «ومن النوم الذي لا ينفع أيضا النوم أول الليل، عقيب غروب الشمس، حتى تذهب فحمة العشاء»
- **Source:** مدارج ج1 p.457. https://shamela.ws/book/8370/429
- **Scope:** faith-specific anchor (Maghrib/Isha), with a universal flavour ("don't crash in the early evening").
- **Planner:**
  - Sleep rule: bedtime is never before Isha.
  - Fill the Maghrib–Isha gap with light tasks: family, review, reading.

### A7. Too much sleep wastes time. Sleep when you really need it, not as a default
- **Quote:** «المفسد الخامس: كثرة النوم. فإنه يميت القلب، ويثقل البدن، ويضيع الوقت»
- **Source:** مدارج ج1 p.456, فصل المفسد الخامس كثرة النوم. https://shamela.ws/book/8370/428
- **Scope:** universal.
- **Planner:** cap the planned sleep at about 8 h (A1). In the weekly review, compare actual sleep with planned sleep.

### A8. Cutting sleep is also harmful: it dries up the capacity to understand and work
- **Quote:** «فمدافعته وهجره مورث لآفات أخرى عظام … وجفاف الرطوبات المعينة على الفهم والعمل»
- **Source:** مدارج ج1 p.457. https://shamela.ws/book/8370/429
- **Scope:** universal.
- **Planner:**
  - Sleep is a protected core block and must never be squeezed to fit study.
  - If the week doesn't fit, drop flexible blocks before you cut sleep.

### A9. Sleep neither more nor less than you need (the Prophet's practice, Zad, EXTRA)
- **Quote:** «ولم يكن يأخذ من النوم فوق القدر المحتاج إليه، ولا يمنع نفسه من القدر المحتاج إليه منه»
- **Source:** زاد المعاد ج4 p.219, فصل في تدبيره لأمر النوم واليقظة. https://shamela.ws/book/21713/1730
- **Scope:** universal.
- **Planner:** set a per-user sleep need (default 8 h, from A1) and treat it as both a floor and a ceiling.

### A10. The Prophet's night shape: sleep early, wake at the start of the second half of the night, then wash and pray (Zad, EXTRA)
- **Quote:** «كان ينام أول الليل، ويستيقظ في أول النصف الثاني، فيقوم ويستاك، ويتوضأ ويصلي ما كتب الله له»
- **Source:** زاد المعاد ج4 p.219. https://shamela.ws/book/21713/1730
- **Scope:** faith-specific (night prayer).
- **Planner:** this supports the segmented-night option in A1. It is a "Night prayer / tahajjud" block anchored at the middle of the night, with sleep before and after it.

### A11. Bedtime routine: go to bed when sleepy, on the right side, with dhikr, not on a full stomach (Zad, EXTRA)
- **Quote:** «فينام إذا دعته الحاجة إلى النوم على شقه الأيمن، ذاكرا الله حتى تغلبه عيناه، غير ممتلئ البدن من الطعام والشراب»
- **Source:** زاد المعاد ج4 p.219. https://shamela.ws/book/21713/1730
- **Scope:** mixed.
  - Universal parts: a wind-down routine and no heavy meal before bed.
  - Faith part: the bedtime adhkar.
- **Planner:**
  - Sleep rule: no meal block in the last part of the evening before bedtime.
  - Optional short "bedtime adhkar / wind-down" habit (5–10 min) right before sleep.
  - Right-side sleeping is a tip, not something to schedule.

### A12. Waking routine: wake, remember Allah, use the siwak, wash, then pray (Zad, EXTRA)
- **Quote:** «فكان يستيقظ إذا صاح الصارخ وهو الديك، فيحمد الله تعالى ويكبره ويهلله ويدعوه، ثم يستاك، ثم يقوم إلى وضوئه»
- **Source:** زاد المعاد ج4 p.225, فصل هديه صلى الله عليه وسلم في اليقظة. https://shamela.ws/book/21713/1736
- **Scope:** mixed. The universal part is a fixed, short wake-up ritual.
- **Planner:** a short "after waking" anchored habit (wake adhkar, then wudu) that starts the "after waking" window.

---

## B. Which time suits which work; the day's order

### B1. The core rule ("the duty of the moment"): in each time, do what that time calls for
- **Quotes:**
  - «إن أفضل العبادة العمل على مرضاة الرب في كل وقت بما هو مقتضى ذلك الوقت ووظيفته»
  - «فالأفضل في كل وقت وحال إيثار مرضاة الله في ذلك الوقت والحال، والاشتغال بواجب ذلك الوقت ووظيفته ومقتضاه»
- **Sources:**
  - مدارج ج1 p.109, فصل أهل مقام إياك نعبد لهم في أفضل العبادة … أربع طرق. https://shamela.ws/book/8370/83
  - مدارج ج1 p.111, same discussion. https://shamela.ws/book/8370/85
- **Scope:** mixed. The examples are worship, but the principle is "the right task depends on the slot".
- **Planner:** this is the conceptual basis for typed time windows. Every window should have a "best use", and blocks should be matched to windows rather than placed anywhere. The examples below (B2–B5) give his concrete mapping.

### B2. The pre-dawn (sahar) is for prayer, Qur'an, du'a, dhikr and seeking forgiveness
- **Quote:** «والأفضل في أوقات السحر الاشتغال بالصلاة والقرآن، والدعاء والذكر والاستغفار»
- **Source:** مدارج ج1 p.110 (same section as B1). https://shamela.ws/book/8370/84
- **Scope:** faith-specific.
- **Planner:**
  - Window "before Fajr / sahar" is reserved for worship: Qur'an, du'a, istighfar.
  - Do not put coursework there by default unless the user asks.
  - Note: Ibn al-Qayyim does NOT say "memorise in the sahar" in these books (see section F).

### B3. At the adhan, stop what you are doing. Pray at the start of the time
- **Quotes (two separate quotations, both on the same page):**
  - «والأفضل في أوقات الأذان ترك ما هو فيه من ورده، والاشتغال بإجابة المؤذن»
  - «والأفضل في أوقات الصلوات الخمس … والمبادرة إليها في أول الوقت»
- **Source:** مدارج ج1 p.110. https://shamela.ws/book/8370/84
- **Scope:** faith-specific.
- **Planner:**
  - Prayers are hard anchors at the start of their time.
  - Any block that overlaps the adhan should end, or pause, at the adhan time with a small buffer.
  - Work blocks are bounded by prayer times. That naturally gives deep-work sessions of about 1.5–3 h.

### B4. People's needs override your private routine: a guest, family rights, someone needing help, a sick visit
- **Quotes:**
  - «والأفضل في وقت حضور الضيف مثلا القيام بحقه، والاشتغال به عن الورد المستحب، وكذلك في أداء حق الزوجة والأهل»
  - «والأفضل في أوقات ضرورة المحتاج إلى المساعدة بالجاه، أو البدن، أو المال الاشتغال بمساعدته، وإغاثة لهفته، وإيثار ذلك على أورادك وخلوتك»
- **Sources:**
  - First quote: مدارج ج1 p.109. https://shamela.ws/book/8370/83
  - Second quote: مدارج ج1 p.110. https://shamela.ws/book/8370/84
- **Scope:** universal (interruption policy).
- **Planner:**
  - Interruption rule: when a genuine obligation comes up (guest, family, someone in need), a *flexible* block may be skipped without penalty.
  - The review should log it as "displaced by a duty", not as a failure.
  - Core blocks (prayer, sleep) are not displaced.

### B5. Seasons: in the last ten nights of Ramadan, retreat and cut social contact. In the first ten days of Dhul-Hijja, do more worship
- **Quotes (two separate quotations):**
  - «والأفضل في العشر الأخير من رمضان لزوم المسجد فيه والخلوة والاعتكاف دون التصدي لمخالطة الناس»
  - «والأفضل في أيام عشر ذي الحجة الإكثار من التعبد»
- **Source:** مدارج ج1 p.110. https://shamela.ws/book/8370/84
- **Scope:** faith-specific.
- **Planner:** a seasonal template.
  - Last 10 of Ramadan: lighten flexible work and social blocks, and add retreat/worship blocks.
  - First 10 of Dhul-Hijja: increase worship-habit frequency.

### B6. A model day: after Fajr, adhkar and Qur'an until sunrise. Then go to work with intention. Hurry to Dhuhr when it comes
- **Quotes:**
  - «فإذا فرغ من صلاة الصبح أقبل بكليته على ذكر الله … حتى تطلع الشمس»
  - «فإذا جاء فرض الظهر بادر إليه»
- **Source:** طريق الهجرتين p.214, فصل فى تقسيم الناس من حيث القوة العلمية والعملية. https://shamela.ws/book/12029/229
- **Scope:** faith-specific.
- **Planner:**
  - Template for the post-Fajr block: morning adhkar as a fixed daily wird that is never skipped («فيجعلها وردا له لا يخل بها أبدا», same page), then optional Qur'an until sunrise, optional duha.
  - After that come the day's work blocks.
  - Dhuhr is a hard anchor.

### B7. Ordinary tasks count too: turn routine activities into worship by intention
- **Quote:** «وإن كان من الأفعال العادية الطبيعية قلبه عبادة بالنية»
- **Source:** طريق الهجرتين p.214. https://shamela.ws/book/12029/229
- **Scope:** faith-specific framing.
- **Planner:** no time cost. Possibly a one-line intention prompt when a study or work block starts.

### B8. The Prophet's daily structure as Ibn al-Qayyim gives it: work in the morning, the late afternoon, and part of the night
- **Quotes (from a hadith he cites, with his gloss):**
  - «واستعينوا بالغدوة والروحة. وشيء من الدلجة»
  - «يعني استعينوا على طاعة الله بالأعمال في هذه الأوقات الثلاثة»
- **Source:** مدارج ج2 p.465, الدرجة الأولى تعظيم الأمر والنهي. https://shamela.ws/book/8370/959
- **Scope:** universal (the hadith's image is a traveller pacing a long journey).
- **Planner:** the effort profile for a day.
  - Main effort in the early morning (ghadwa).
  - A second push in the late afternoon (rawha).
  - "A little" at night (dulja): a *short* night block, not a long one.

---

## C. How much, how often: pacing, consistency, low energy

### C1. Do not overload. Extremes such as praying all night lead to burnout. Do what you can sustain
- **Quotes:**
  - «وغلو يخاف منه الانقطاع والاستحسار. كقيام الليل كله. وسرد الصيام الدهر أجمع»
  - «عليكم من الأعمال ما تطيقون»
- **Source:** مدارج ج2 p.465. https://shamela.ws/book/8370/959
- **Scope:** universal.
- **Planner:**
  - Cap the total scheduled load.
  - Warn when the plan has no rest.
  - When adding blocks, prefer a smaller duration that will actually be done over a large one.
  - In the review, if completion is under about 60%, *reduce* load rather than add more.

### C2. Stop when tired. Work while you are fresh, and rest when energy drops
- **Quote:** «ليصل أحدكم نشاطه. فإذا فتر فليرقد»
- **Source:** مدارج ج2 p.465 (a hadith he cites). https://shamela.ws/book/8370/959
- **Scope:** universal.
- **Planner:**
  - Put demanding blocks in peak or high-energy windows.
  - Allow "half" as a legitimate outcome when energy fades.
  - Never schedule demanding work straight after a long block without a break.

### C3. Consistency beats bursts: the most beloved deed is the one kept up
- **Quote:** «أحب العمل إلى الله: ما داوم عليه صاحبه»
- **Source:** مدارج ج3 p.27, فصل محبة العبد لربه ومحبة الرب لعبده (a hadith he cites). https://shamela.ws/book/8370/1003
- **Scope:** universal.
- **Planner:**
  - For habits, prefer daily small durations (for example 15–20 min × 7) over one long weekly block.
  - The review should reward streaks or regularity, not only total minutes.

### C4. Low-energy periods: when motivated, add extras; when not, keep only the essentials
- **Quote:** «إن لهذه القلوب إقبالا وإدبارا. فإذا أقبلت فخذوها بالنوافل. وإن أدبرت فألزموها الفرائض»
- **Source:** مدارج ج3 p.122, فصل منزلة الوقت (start of the page; the quote is from 'Umar, approved by Ibn al-Qayyim). https://shamela.ws/book/8370/1098
- **Scope:** universal (core vs extras), with a worship framing.
- **Planner:** this maps directly onto core vs flexible.
  - Low-energy day or week: run "minimum mode", with core blocks only and flexible blocks hidden or optional.
  - High-energy day: unlock the flexible and extra blocks.
  - The weekly review can switch modes.

### C5. Slumps are normal. A slump that keeps the essentials and drops nothing obligatory is fine
- **Quote:** «فمن كانت فترته إلى مقاربة وتسديد، ولم تخرجه من فرض، ولم تدخله في محرم: رجا له أن يعود خيرا مما كان»
- **Source:** مدارج ج3 p.122. https://shamela.ws/book/8370/1098
- **Scope:** universal (with a fard/haram framing).
- **Planner:** the review message after a bad week: no guilt as long as the core held. The test of a slump week is "did the core blocks survive?"

### C6. A planned pause to recharge is part of the journey. Every burst of effort has a lull
- **Quote:** «إما أن يقف ليجم نفسه، ويعدها للسير، فهذا وقفته سير، ولا تضره الوقفة، فإن لكل عمل شرة، ولكل شرة فترة»
- **Source:** مدارج ج1 p.278, فصل توبة الخواص. https://shamela.ws/book/8370/252
- **Scope:** universal.
- **Planner:**
  - Schedule deliberate recovery (a lighter day each week, or a rest block after a heavy period).
  - Label it as "recharge", so a planned pause is not counted as skipping.

### C7. Rest has a defined amount: enough to recharge. More becomes laziness, and less wears you out
- **Quotes:**
  - «وللراحة حد وهو إجمام النفس والقوى المدركة والفعالة للاستعداد للطاعة واكتساب الفضائل»
  - «فمتى زاد على ذلك صار توانيا وكسلا … ومتى نقص عنه صار مضرا بالقوى موهنا لها»
- **Source:** الفوائد p.140, فصل للأخلاق حد متى جاوزته صارت عدوانا. https://shamela.ws/book/6832/137
- **Scope:** universal.
- **Planner:**
  - Rest and recreation blocks are *required* (a floor) but capped (a ceiling).
  - The review flags both "no rest at all" and "rest blocks swallowing the day".

### C8. Take from food, sleep and company only what helps your goal
- **Quote:** «ترك الفضول التي تشغل عن المقصود من الطعام والشراب والمنام والخلطة فيأخذ من ذلك ما يعينه على طلبه»
- **Source:** الفوائد p.145. The page title shows the next section heading (فصل من كلام عبد الله بن مسعود); the quoted text is the end of the preceding fasl. https://shamela.ws/book/6832/142
- **Scope:** universal.
- **Planner:** size meal, sleep and social blocks to "what supports the goal" (see A1, D1). Avoid open-ended blocks.

### C9. Missed a block? Make it up the same day in another slot
- **Quote:** «ولم يكن صلى الله عليه وسلم يدع قيام الليل حضرا ولا سفرا، وكان إذا غلبه نوم أو وجع، صلى من النهار ثنتي عشرة ركعة»
- **Source:** زاد المعاد ج1 p.313, فصل هديه صلى الله عليه وسلم في قيام الليل (EXTRA). https://shamela.ws/book/21713/279
- **Scope:** the example is faith-specific, but the pattern is universal.
- **Planner:** a recovery rule. When a core habit block is skipped because of sleep or illness, offer a make-up slot later the same day (in daytime), instead of just marking it skipped.

### C10. Exercise: after the meal has digested, at moderate intensity, built up gradually
- **Quotes:**
  - «ووقت الرياضة بعد انحدار الغذاء، وكمال الهضم، والرياضة المعتدلة هي التي تحمر فيها البشرة»
  - «وكذلك رياضة المشي بالتدريج شيئا فشيئا»
- **Source:** زاد المعاد ج4 p.226, فصل هديه صلى الله عليه وسلم في الرياضة (EXTRA). https://shamela.ws/book/21713/1737
- **Scope:** universal.
- **Planner:**
  - Do not place exercise right after a meal block; leave a gap of about 2 h or more.
  - Target "moderate" (the same page says that pouring sweat counts as excessive: «وأما التي يلزمها سيلان العرق فمفرطة»).
  - Use progressive overload: increase duration a little each week.

### C11. Every faculty grows with practice, memory included. Train it the same way, gradually
- **Quote:** «فإن من استكثر من الحفظ قويت حافظته، ومن استكثر من الفكر قويت قوته المفكرة»
- **Source:** زاد المعاد ج4 p.226 (EXTRA). https://shamela.ws/book/21713/1737
- **Scope:** universal.
- **Planner:** memorisation and problem-solving are trainable "muscles". Schedule them as frequent recurring blocks (for example daily), and ramp their duration up slowly, like exercise.

---

## D. Company, distractions, focus

### D1. Rule for socialising: join people in good things, and withdraw from evil and from excess idle socialising
- **Quote:** «والضابط النافع في أمر الخلطة أن يخالط الناس في الخير كالجمعة والجماعة، والأعياد والحج، وتعلم العلم، والجهاد، والنصيحة ويعتزلهم في الشر، وفضول المباحات»
- **Source:** مدارج ج1 p.453, المفسد الأول كثرة الخلطة. https://shamela.ws/book/8370/425
- **Scope:** mixed. Its examples include study groups («تعلم العلم»).
- **Planner:**
  - Social time is scheduled on purpose: congregational prayer, Jumu'a, study groups, family.
  - Open-ended "hanging out" is limited.
  - Study-group blocks count as *good* company.

### D2. Why: too much mixing scatters your mind and makes you neglect your own priorities
- **Quote:** «وإضاعة مصالحه، والاشتغال عنها بهم وبأمورهم، وتقسم فكره في أودية مطالبهم وإراداتهم»
- **Source:** مدارج ج1 p.452, المفسد الأول كثرة الخلطة. https://shamela.ws/book/8370/424
- **Scope:** universal.
- **Planner:** protect deep-work blocks from social interruptions (a "do not disturb" label). Batch social contact into its own blocks.

### D3. If you must sit in idle company, try to turn it into something good
- **Quote:** «وإن دعت الحاجة إلى خلطتهم في فضول المباحات، فليجتهد أن يقلب ذلك المجلس طاعة لله إن أمكنه»
- **Source:** مدارج ج1 p.453. https://shamela.ws/book/8370/425
- **Scope:** mixed.
- **Planner:** no time rule. At most a tip shown with social blocks.

### D4. Stay in the present block. Thinking about the past and future wastes the present
- **Quote:** «فإن الاشتغال بالوقت الماضي والمستقبل يضيع الوقت الحاضر، وكلما حضر وقت اشتغل عنه بالطرفين. فتصير أوقاته كلها فواتا»
- **Source:** مدارج ج3 p.124, حقيقة الوقت (منزلة الوقت). https://shamela.ws/book/8370/1100
- **Scope:** universal.
- **Planner:**
  - During a block, show only that block's task.
  - Planning and review happen in their *own* dedicated blocks (see E1, E4), not during work.

### D5. Fill your time on purpose, or it gets filled with junk. "Time is a sword"
- **Quote:** «الوقت سيف. فإن قطعته وإلا قطعك. ونفسك إن لم تشغلها بالحق، وإلا شغلتك بالباطل»
- **Source:** مدارج ج3 p.125, حقيقة الوقت. This is al-Shafi'i's quote, which Ibn al-Qayyim praises. https://shamela.ws/book/8370/1101
- **Scope:** universal.
- **Planner:** do not leave large unplanned gaps. Fill them with flexible blocks or light defaults (reading, review). An empty slot is a risk.

### D6. Stop a distracting thought early, before it becomes a habit
- **Quote:** «دافع الخطرة فإن لم تفعل صارت فكرة … فإن لم تتداركه بضده صار عادة فيصعب عليك الانتقال عنها»
- **Source:** الفوائد p.31, فائدة قوله تعالى ألهاكم التكاثر. https://shamela.ws/book/6832/29
- **Scope:** universal.
- **Planner:**
  - For a "break a habit" goal (for example phone use), intervene at the trigger, early.
  - In the review, track a bad habit as a counted skip-type behaviour.
  - The phrase «بضده» suggests replacing the habit with an opposite block.

### D7. Deep study needs undivided time; study cannot be done half-attentively (Miftah, EXTRA)
- **Quote:** «فان العلم صناعة القلب وشغله فما لم تتفرغ لصناعته وشغله لم تنلها» (the edition prints فان without hamza)
- **Source:** مفتاح دار السعادة ج1 p.142. https://shamela.ws/book/6840/141
- **Scope:** universal.
- **Planner:**
  - Study blocks are single-purpose, at least 60–90 min.
  - Place them in peak windows.
  - No multitasking with social or entertainment blocks.

---

## E. Priorities, planning horizons, review

### E1. Prioritise: the most important thing that will be lost if not done now comes first. Push back what is neither important nor urgent
- **Quotes:**
  - «قدم الأهم فالأهم الذي يخشى فوته، وأخر الذي ليس بأهم ولا يخاف فوته»
  - «إيثار أكبر المصلحتين وأعلاهما، وإن فاتت المصلحة التي هي دونها»
- **Source:** الداء والدواء p.155, فصل الخطرة. https://shamela.ws/book/158/149
- **What else is on the page:**
  - He then names the hard cases: "important but not time-sensitive" vs "unimportant but time-sensitive".
  - He says most people wrongly favour the latter («يؤثر غير المهم الذي لا يفوت على المهم الذي يفوت», as printed).
- **Scope:** universal.
- **Planner:** a priority ordering when placing blocks.
  - (1) Important and deadline-bound.
  - (2) Important, no deadline: protect a recurring slot so it does not starve.
  - (3) Unimportant but time-bound: small slots only.
  - (4) Neither: drop.
  - When blocks clash, keep the one with the greater benefit.

### E2. "Use every moment for what is most worth it": the single biggest gain
- **Quote:** «أعظم الربح في الدنيا أن تشغل نفسك كل وقت بما هو أولى بها وأنفع لها في معادها»
- **Source:** الفوائد p.31. https://shamela.ws/book/6832/29
- **Scope:** mixed.
- **Planner:** the same ordering principle as E1 and B1. Each window gets its highest-value available task.

### E3. Procrastination comes from feeling you have lots of time. Plan in short horizons
- **Quote:** «وإضاعة الوقت من طول الأمل»
- **Source:** الفوائد p.112, فصل لله سبحانه على عبده أمر أمره به. https://shamela.ws/book/6832/109
- **Scope:** universal.
- **Planner:** see E4. Plan the week, and execute the day.

### E4. Treat each day and night as one stage of a journey. Focus on finishing today's stage well, then the next
- **Quotes:**
  - «فكل يوم وليلة مرحلة من المراحل»
  - «فالكيس الفطن هو الذى يجعل كل مرحلة نصب عينيه فيهتم بقطعها سالما غانما، فإذا قطعها جعل الأخرى نصب عينيه»
- **Source:** طريق الهجرتين p.185, قاعدة نافعة (within فصل فى تقسيم الناس من حيث القوة العلمية والعملية). https://shamela.ws/book/12029/200
- **Same passage:** a long horizon breeds procrastination: «ولا يطول عليه الأمد فيقسو قلبه ويمتد أمله».
- **Scope:** universal.
- **Planner:**
  - The unit of execution is one day and night.
  - The daily view shows only today.
  - A short end-of-day check ("was this stage finished safely?") then sets up tomorrow.
  - This supports a nightly 2–5 min check-in in addition to the weekly review.

### E5. Hierarchical time: year, months, days, hours, breaths
- **Quote:** «السنة شجرة والشهور فروعها والأيام أغصانها والساعات أوراقها والأنفاس ثمرها»
- **Source:** الفوائد p.164, فصل السنة شجرة. https://shamela.ws/book/6832/161
- **Scope:** universal (a metaphor).
- **Planner:** justifies nested planning: yearly goals, then monthly, then the weekly plan, then daily blocks. Small units (hours) are where the harvest actually happens.

### E6. Thinking about how short time is makes you serious. Planning worldly interests is a legitimate kind of thinking
- **Quotes:**
  - «وكلما فكر في قصر الأمل وضيق الوقت أورثه ذلك الجد والاجتهاد وبذل الوسع في اغتنام الوقت»
  - «ويليها أربعة فكر في مصالح الدنيا وطرق تحصيلها»
- **Source:** الفوائد p.198, قاعدة جليلة أصل الخير والشر من قبل التفكر. https://shamela.ws/book/6832/195
- **Scope:** universal.
- **Planner:** a planning or review block is itself valuable time. It is "thinking about how to obtain benefit and avoid harm", so give it a real slot (for example a 20–30 min weekly planning block).

### E7. Your time is your life. What is spent in heedlessness doesn't count
- **Quote:** «فوقت الإنسان هو عمره في الحقيقة، وهو مادة حياته الأبدية في النعيم المقيم … وهو يمر أسرع من السحاب»
- **Source:** الداء والدواء p.156, فصل الخطرة. https://shamela.ws/book/158/150
- **Scope:** universal.
- **Planner:** motivational framing for the weekly review. No direct block rule.

### E8. Muhasaba: what to review. Compare what you received with what you gave
- **Quote:** «المحاسبة لها ثلاثة أركان: أحدها: أن تقايس بين نعمته وجنايتك»
- **Source:** مدارج ج1 p.188, أركان المحاسبة. https://shamela.ws/book/8370/162
- **Scope:** faith-specific.
- **Planner:** the weekly review can include a short "blessings vs shortfalls" reflection prompt.
  - NOTE: these books give the *content* of muhasaba, but **no time** for doing it (see F).

### E9. Revise as well as learn: thinking acquires knowledge, and recalling keeps it. Discuss what you learn with others (Miftah, EXTRA)
- **Quotes:**
  - «فالتذكر يفيد تكرار القلب على ما علمه وعرفه ليرسخ فيه ويثبت»
  - «فالتفكر يحصله والتذكر يحفظه»
  - «مطارحته ومذاكرته تلقيحه»
- **Source:** مفتاح دار السعادة ج1 p.183, فصل إذا عرف هذا فالفكر هو احضار معرفتين. https://shamela.ws/book/6840/182
- **Scope:** universal.
- **Planner:**
  - Each study subject gets two block types: "learn new" (tafakkur) and "review / recall" (tadhakkur), alternating through the week.
  - Plus a discussion or study-partner block (mudhakara).

---

## F. Extra items (faith-specific): du'a windows, family time

### F1. Best times for du'a: last third of the night, the adhan, between adhan and iqama, after the obligatory prayers, the last hour after Asr on Friday
- **Quote:** «الثلث الأخير من الليل، وعند الأذان، وبين الأذان والإقامة، وأدبار الصلوات المكتوبات … وآخر ساعة بعد العصر»
- **Source:** الداء والدواء p.12, فصل أوقات الإجابة. https://shamela.ws/book/158/6
- **Scope:** faith-specific.
- **Planner:**
  - Short du'a habit blocks anchored "after prayer".
  - A weekly Friday "last hour before Maghrib" du'a block.
  - The night block in A1/A10 sits in the last third.

### F2. Recreation with family: the Prophet raced his wife and let her watch games (Zad, EXTRA)
- **Quote:** «أنه يمكنها من اللعب ويريها الحبشة وهم يلعبون في مسجده … وسابقها في السفر على الأقدام مرتين»
- **Source:** زاد المعاد ج1 p.146, فصل في هديه في النكاح ومعاشرته صلى الله عليه وسلم أهله. https://shamela.ws/book/21713/112
- **Scope:** universal (play and family recreation are legitimate).
- **Planner:** a recurring family or recreation block is legitimate and core-worthy for married users. Physical play can double as exercise.

---

## G. Looked for but NOT found (in these books' texts as downloaded)

Searches were run over the full text of all six downloaded books with diacritics removed.
- **A specific time for muhasaba** (for example "every night before sleep"). Not found. The 'Umar saying «حاسبوا أنفسكم قبل أن تحاسبوا» is quoted (مدارج ج1 p.187, https://shamela.ws/book/8370/161), but with no time. Ibn al-Qayyim's well-known before/after-action muhasaba scheme is in إغاثة اللهفان, which is outside this list.
- **"Memorise in the sahar / before Fajr" or "study after Fajr / at bukur".** Not found in these books.
  - The sahar is assigned to prayer, Qur'an and istighfar (B2).
  - The post-Fajr hour is "booty time" in general (A3) and dhikr/Qur'an (B6).
  - No explicit study-timing advice exists. The hadith "būrika li-ummatī fī bukūrihā" does not occur in any of the six books.
- **Studying after Isha / night study (sahar with books).** Not found.
- **The word "qaylula".** The nap is called «نومة الهاجرة» (https://shamela.ws/book/21713/1732) and «نوم وسط النهار» (https://shamela.ws/book/8370/429) instead.
- **A division of the day into fixed parts** (for example "a third for Allah, a third for family, a third for self"). Not found.
- **Explicit numbers for rest or recreation** (hours per day), and explicit durations or frequencies for study sessions. Not found. Only qualitative limits exist (C7). The sole hard number in all these texts is "about eight hours" of sleep (A1).
- **Deadlines and advance planning** in a project sense. Not found. The nearest are E3–E6 (short horizons, the daily stage, and thinking about how to obtain benefits).
- **"The Prophet disliked sleep before Isha and talk after it."** The talk-after-Isha half was not found in Zad. Only the sleep-before-Isha half was found, in مدارج (A6).
- **ترويح as a rule.** The word appears only in spiritual senses (for example ترويح الأنس), not as recreation advice. The recreation advice is C6, C7 and F2.

---

## Verification

A script parsed every «…» quotation in this file together with the shamela URL in the same finding. It loads the saved text of that page, removes tashkeel (U+0610–061A, U+064B–065F, U+0670, U+06D6–06ED, tatweel) and collapses whitespace. It then splits each quotation at "…" and checks that every piece occurs verbatim.

**Result (final run): 75 quotations checked, 75 PASS, 0 FAIL.** No quote is longer than 30 words.

- The first run had 74 PASS and 1 FAIL. The failure was D7 (Miftah): I had typed «فإن» where the edition prints «فان». The quote was corrected to the printed form and re-verified. Nothing was removed.
- Caveat: the check is exact after removing tashkeel. It does not normalise hamza or alif forms, so every quote matches the printed spelling of the cited edition.
- Caveat on headings: shamela's page label is the heading in force at the *top* of the page. Where a new fasl starts partway down the page (8370/429, 6832/142), the bracketed heading given above is the one that governs the quoted text.
