import type { Locale } from '../domain/types';

export interface TeacherAxisRow {
  axis: string;
  range: string;
  sound: string;
  visual: string;
}

export interface CurriculumLink {
  subject: string;
  code: string;
  text: string;
  activity: string;
}

export interface LessonStep {
  time: string;
  title: string;
  detail: string;
}

export interface RubricRow {
  aspect: string;
  looks: string;
  growing: string;
  starting: string;
}

export interface SubjectSheet {
  id: 'science' | 'korean' | 'english';
  subject: string;
  title: string;
  lead: string;
  activities: Array<{ title: string; detail: string }>;
  prompts: string[];
}

export interface TeacherContent {
  axisRows: TeacherAxisRow[];
  questions: string[];
  activitySteps: string[];
  curriculumLinks: CurriculumLink[];
  curriculumSource: string;
  lessonPlan: LessonStep[];
  rubric: RubricRow[];
  worksheetPrompts: string[];
  subjectSheets: SubjectSheet[];
  card: {
    kicker: string;
    title: string;
    lead: string;
    axesTitle: string;
    stepsTitle: string;
    questionsTitle: string;
    curriculumTitle: string;
    footer1: string;
    footer2: string;
  };
  lesson: {
    kicker: string;
    title: string;
    lead: string;
    goalsTitle: string;
    goals: string[];
    flowTitle: string;
    flowCols: [string, string, string];
    prepTitle: string;
    prep: string[];
    notesTitle: string;
    notes: string[];
  };
  worksheet: {
    kicker: string;
    title: string;
    lead: string;
    groupName: string;
    date: string;
    moodName: string;
    rubricTitle: string;
    rubricCols: [string, string, string, string];
    rubricNote: string;
  };
  diary: {
    kicker: string;
    title: string;
    lead: string;
    dayLabel: string;
    fields: { mood: string; axes: string; weather: string; note: string };
  };
}

const KO: TeacherContent = {
  axisRows: [
    {
      axis: '에너지',
      range: '차분함 ↔ 활발함',
      sound: '빠르기(분당 50~78박), 멜로디 음 개수(한 마디 1~6개), 패드 소리의 느린 물결',
      visual: '구름과 들풀의 흔들림 속도, 별 반짝임, 물결의 움직임',
    },
    {
      axis: '온도',
      range: '차가움 ↔ 따뜻함',
      sound: '조성(단조·도리안 ↔ 장조·리디안), 화음의 여린 음(7도·9도), 음색 밝기',
      visual: '하늘 색(청록·남색 ↔ 주황·복숭아), 해와 달의 색',
    },
    {
      axis: '밝기',
      range: '어두움 ↔ 환함',
      sound: '로우패스 컷오프(500Hz~6kHz), 높은 벨 소리 양, 노이즈 밝기',
      visual: '해·달·지평선 밝기, 별의 수, 안개',
    },
    {
      axis: '무게',
      range: '가벼움 ↔ 묵직함',
      sound: '저음 드론(55~110Hz), 잔향 길이(1.2~3.5초), 노이즈 양',
      visual: '구름·안개 두께, 비·눈 입자의 양, 물결 높이',
    },
  ],
  questions: [
    '이 기분을 색으로 바꾸면 어떤 색인가요? 왜 그 색을 골랐나요?',
    '빠르기(에너지)를 바꾸면 어떤 감정이나 장면이 될까요?',
    '무게를 바꾸면 소리와 화면은 어떻게 달라질까요?',
    '친구가 만든 기분을 듣고 어떤 장면이 떠오르나요?',
    '같은 기분을 소리 대신 다른 재료(색종이, 몸짓, 낱말)로 표현한다면?',
  ],
  activitySteps: [
    '스튜디오에서 슬라이더 네 개를 움직여 지금의 기분을 만들어 봅니다. 프리셋으로 시작해도 좋아요.',
    '소리를 켜고 슬라이더를 하나씩 바꾸며 소리와 화면이 어떻게 달라지는지 살펴봅니다.',
    '마음에 드는 기분에 이름을 붙이고 카드 PNG로 저장하거나 공유 코드로 친구에게 보냅니다.',
    '친구의 기분을 들어 보고, 아래 질문으로 느낌과 표현 방식을 이야기합니다.',
  ],
  curriculumLinks: [
    {
      subject: '음악',
      code: '[6음02-01]',
      text: '음악을 듣고 음악의 요소를 감지하며 구별한다.',
      activity: '슬라이더를 바꾸며 빠르기·셈여림·음색의 변화를 듣고 구별하기',
    },
    {
      subject: '음악',
      code: '[6음03-03]',
      text: '음악의 요소를 활용하여 간단한 음악을 만든다.',
      activity: '네 축으로 템포·조성·음색·저음을 조절해 나만의 기분 음악 만들기',
    },
    {
      subject: '음악',
      code: '[6음03-01]',
      text: '느낌과 아이디어를 떠올려 여러 매체나 방법으로 자신감 있게 표현한다.',
      activity: '기분을 소리·색·이름·카드로 표현하고 발표하기',
    },
    {
      subject: '음악',
      code: '[6음01-03]',
      text: '소리의 어울림을 생각하며 다양한 방법으로 함께 표현한다.',
      activity: '친구의 기분을 이어받아 ‘두 기분 합치기’로 함께 표현하기',
    },
    {
      subject: '음악',
      code: '[6음03-04]',
      text: '생활 주변 상황이나 이야기를 활용하여 음악을 만들며 열린 태도를 갖는다.',
      activity: '오늘의 기분·날씨·교실 이야기를 기분 음악으로 만들기',
    },
    {
      subject: '미술',
      code: '[6미01-02]',
      text: '자신이나 주변 환경에서 찾은 감각적 특징, 느낌, 생각 등을 관련지어 나타낼 수 있다.',
      activity: '소리와 하늘 색을 감각 언어로 연결해 설명하기',
    },
    {
      subject: '미술',
      code: '[6미02-05]',
      text: '미술과 타 교과의 내용과 방법을 융합하는 활동을 자유롭게 시도할 수 있다.',
      activity: '음악·미술·도덕을 넘나드는 기분 표현 활동',
    },
    {
      subject: '미술',
      code: '[6미02-02]',
      text: '디지털 매체 등 다양한 표현 재료와 용구를 탐색하여 작품 제작에 활용할 수 있다.',
      activity: '기분 카드 PNG·영상으로 디지털 작품 남기기',
    },
    {
      subject: '도덕',
      code: '[4도01-01]',
      text: '자신의 감정을 소중히 여기며 존중하는 태도를 바탕으로 내가 누구인가를 탐구한다.',
      activity: '지금 내 기분을 알아차리고 이름 붙여 보기',
    },
    {
      subject: '도덕',
      code: '[4도02-03]',
      text: '공감의 태도가 필요한 이유를 이해하고 도덕적 상상력을 바탕으로 대상과 상황에 따라 감정을 나누는 방법을 탐구하여 실천한다.',
      activity: '친구의 기분을 듣고 공감하는 말 나누기',
    },
    {
      subject: '도덕',
      code: '[4도02-02]',
      text: '친구 사이의 배려에 대한 올바른 이해를 바탕으로 일상생활에서 배려에 기반한 도덕적 관계를 맺을 수 있는 방안을 탐색한다.',
      activity: '친구가 나눈 기분 링크에 배려의 말로 응답하기',
    },
    {
      subject: '도덕',
      code: '[6도02-02]',
      text: '편견이 발생하는 이유를 탐색하여 해결 방안을 살펴보고, 다양성 존중을 바탕으로 다른 사람과 올바른 관계를 맺기 위한 실천 방안을 탐구한다.',
      activity: '서로 다른 기분과 표현 방식을 존중하며 감상하기',
    },
  ],
  curriculumSource:
    '출처: 2022 개정 교육과정(교육부 고시, NCIC) 성취기준 원문 인용. 학년군 5~6 중심, 도덕 일부는 3~4.',
  lessonPlan: [
    {
      time: '도입 5분',
      title: '오늘의 기분 떠올리기',
      detail:
        '무드 신스 수업 모드를 프로젝터로 띄우고 “지금 기분을 색과 날씨로 말하면?” 질문으로 시작합니다. 오늘의 기분을 네 축(에너지·온도·밝기·무게)과 연결해 봅니다.',
    },
    {
      time: '활동 1 · 10분',
      title: '슬라이더 탐색과 감상',
      detail:
        '스튜디오에서 프리셋을 출발점으로 삼아 슬라이더를 하나씩 바꾸며 소리와 화면의 변화를 관찰하고 활동지에 기록합니다. ‘친구 기분 맞히기 놀이’로 음악 요소 듣기에 흥미를 더합니다.',
    },
    {
      time: '활동 2 · 10분',
      title: '나만의 기분 만들기',
      detail:
        '모둠별로 한 사람씩 기분을 만들고 이름을 붙입니다. ‘이름 고정’으로 이름을 다듬고, 카드 PNG나 공유 코드(QR)로 모둠원에게 나눕니다. 친구의 기분을 이어받아 ‘두 기분 합치기’로 함께 표현해 봅니다.',
    },
    {
      time: '감상·공유 10분',
      title: '기분 갤러리와 대화',
      detail:
        '친구의 기분을 듣고 어떤 장면·색·감정이 떠오르는지 이야기합니다. “빠르기를 바꾸면 어떤 감정이 될까?”, “같은 기분을 다른 재료로 표현한다면?” 같은 질문으로 표현의 다양성을 존중합니다.',
    },
    {
      time: '정리 5분',
      title: '오늘의 기분 한 줄',
      detail:
        '스튜디오 메모에 오늘 수업이 남긴 기분을 한 줄로 적고, 마음에 들면 저장합니다. 교사는 관찰 루브릭으로 탐색·표현·설명·협력의 모습을 기록합니다.',
    },
  ],
  rubric: [
    {
      aspect: '탐색',
      looks: '슬라이더와 소리·화면의 관계를 스스로 찾아 조절한다.',
      growing: '안내에 따라 슬라이더를 움직이며 변화를 알아차린다.',
      starting: '슬라이더를 움직여 보는 데 교사의 도움이 필요하다.',
    },
    {
      aspect: '표현',
      looks: '자신의 기분을 소리·색·이름으로 구체적으로 표현한다.',
      growing: '기분을 떠올리고 몇 가지 축을 바꾸어 표현한다.',
      starting: '프리셋을 그대로 사용하거나 표현을 정하지 못한다.',
    },
    {
      aspect: '설명',
      looks: '왜 그렇게 설정했는지 음악 요소와 감각 언어로 설명한다.',
      growing: '느낌을 말로 설명하려고 시도한다.',
      starting: '설정 이유를 말로 표현하기 어려워한다.',
    },
    {
      aspect: '협력',
      looks: '친구의 기분을 존중하며 듣고 공감·배려의 말로 응답한다.',
      growing: '친구의 기분을 듣고 간단히 반응한다.',
      starting: '친구의 표현에 관심을 갖기 어려워한다.',
    },
  ],
  worksheetPrompts: [
    '우리 모둠의 기분 이름을 지어 보세요.',
    '네 축(에너지·온도·밝기·무게)을 어떤 값으로 정했나요? 그 까닭은?',
    '이 기분의 소리는 어떤 느낌인가요? (빠르기, 높낮이, 울림 등)',
    '이 기분의 하늘과 날씨는 어떤 모습인가요?',
    '친구의 기분을 듣고 떠오른 장면을 한 문장으로 적어 보세요.',
    '같은 기분을 소리 대신 색종이·몸짓·낱말로 표현한다면 어떻게 할까요?',
  ],
  subjectSheets: [
    {
      id: 'science',
      subject: '과학',
      title: '소리와 파동으로 기분 읽기',
      lead: '슬라이더를 움직이며 소리의 높낮이·크기·음색이 어떻게 달라지는지 관찰하고, 소리가 진동이라는 것을 확인해 봅니다.',
      activities: [
        {
          title: '높낮이 관찰',
          detail:
            '온도 슬라이더를 차가움에서 따뜻함으로 옮기며 조성이 단조에서 장조로 바뀔 때 멜로디의 높낮이와 느낌이 어떻게 달라지는지 적어 봅니다.',
        },
        {
          title: '진동으로 느끼기',
          detail:
            '스피커 가까이에 얇은 종이나 고무줄을 두고 소리를 켜서 진동을 관찰합니다. 소리가 멈추면 진동도 멈추는지 확인합니다.',
        },
        {
          title: '소리의 세기와 귀 보호',
          detail:
            '볼륨을 낮게 유지하고, 오랜 시간 큰 소리를 듣지 않도록 약속합니다. 소리의 세기는 귀 건강과 어떻게 연결될까요?',
        },
      ],
      prompts: [
        '소리가 나는 동안 무엇이 떨고 있나요?',
        '빠르기를 바꾸면 소리의 높낮이와 빠르기 중 무엇이 변하나요?',
      ],
    },
    {
      id: 'korean',
      subject: '국어',
      title: '감각 형용사로 기분 쓰기',
      lead: '기분 이름과 장면 설명에서 감각을 나타내는 낱말을 찾고, 나만의 감각 형용사로 기분을 표현해 봅니다.',
      activities: [
        {
          title: '감각 낱말 찾기',
          detail:
            '무드 신스가 만들어 준 기분 이름과 문장에서 눈·귀·피부로 느끼는 낱말을 찾아 밑줄을 그어 봅니다.',
        },
        {
          title: '세 낱말로 기분 쓰기',
          detail: '지금 기분을 형용사 세 개로 표현하고, 왜 그 낱말을 골랐는지 친구에게 설명합니다.',
        },
        {
          title: '기분 시 한 줄',
          detail: '카드의 장면을 보고 한 줄 시를 지어 기분 일기 워크시트에 적습니다.',
        },
      ],
      prompts: [
        '이 기분을 눈으로 보면 어떤 색과 모양인가요?',
        '이 기분을 소리로 들으면 어떤 낱말이 떠오르나요?',
      ],
    },
    {
      id: 'english',
      subject: 'English',
      title: 'Emotion Words & Mood Sharing',
      lead: 'Use simple emotion adjectives and “It feels …” / “It sounds …” patterns to describe a mood and ask a friend about theirs.',
      activities: [
        {
          title: 'Word bank',
          detail:
            'Collect emotion words shown on the mood card: calm, cozy, chilly, sparkling, heavy, lazy, damp and more.',
        },
        {
          title: 'It feels / It sounds',
          detail: 'Write two sentences about your mood: “My mood feels cozy.” “It sounds warm and slow.”',
        },
        {
          title: 'Ask a friend',
          detail:
            'Interview a partner: “How does your mood feel? What colour is it?” Record their answers in the worksheet.',
        },
      ],
      prompts: [
        'Which emotion word describes your mood best? Why?',
        'How does your mood change when you move the energy slider?',
      ],
    },
  ],
  card: {
    kicker: 'Mood Synth · 음악 × 미술 × 감정 표현',
    title: '무드 신스 교실 활동 카드',
    lead: '슬라이더 네 개로 오늘의 기분을 소리와 하늘로 표현해 보세요. 정답도 점수도 없고, 각자 느낀 것을 나누는 것이 목표예요.',
    axesTitle: '네 가지 축',
    stepsTitle: '활동 순서 (20~30분)',
    questionsTitle: '이야기해 볼 질문',
    curriculumTitle: '2022 개정 교육과정 성취기준 연계',
    footer1:
      '함께 쓰는 방법 · 친구의 기분은 공유 코드(#m=…)나 QR, 카드 PNG로 나눌 수 있어요. 링크에는 메모가 담기지 않아요.',
    footer2:
      '무드 신스는 재미와 표현을 위한 기분 놀이이며 의학적 진단이나 치료가 아니에요. · 계정·서버 없이 브라우저에서만 동작해요.',
  },
  lesson: {
    kicker: 'Mood Synth · 수업안',
    title: '무드 신스 40분 수업안',
    lead: '음악·미술·도덕을 잇는 기분 표현 수업입니다. 프로젝터에 수업 모드(#classroom)를 띄워 두면 진행이 쉬워요.',
    goalsTitle: '수업 목표',
    goals: [
      '네 가지 축(에너지·온도·밝기·무게)이 소리와 화면의 어떤 요소로 바뀌는지 안다.',
      '자신의 기분을 소리·색·이름으로 표현하고 그 까닭을 말한다.',
      '친구의 기분 표현을 존중하며 듣고 공감·배려의 말로 응답한다.',
    ],
    flowTitle: '수업 흐름',
    flowCols: ['시간', '단계', '활동 내용'],
    prepTitle: '준비물',
    prep: [
      '인터넷이 되는 교실 컴퓨터·프로젝터(첫 방문 뒤에는 오프라인에서도 동작)',
      '학생용 기기(태블릿·노트북·휴대폰) 또는 모둠별 기기 1대',
      '모둠 활동지, 필기도구',
    ],
    notesTitle: '운영 유의점',
    notes: [
      '소리는 ‘기분 듣기’를 눌러야만 나요. 수업 전 기기 볼륨을 낮게 맞춰 주세요.',
      '계정·개인정보를 받지 않아요. 메모는 기기에만 저장되고 공유 링크에 들어가지 않아요.',
      '의학적 진단·치료가 아니므로 감정을 평가하거나 점수화하지 않아요.',
    ],
  },
  worksheet: {
    kicker: 'Mood Synth · 모둠 활동지',
    title: '우리 모둠의 기분 만들기',
    lead: '아래 빈칸을 채우며 모둠의 기분을 소리와 하늘로 표현해 보세요.',
    groupName: '모둠 이름',
    date: '날짜',
    moodName: '우리 모둠 기분 이름',
    rubricTitle: '관찰 루브릭 (점수 없음 · 서술형 피드백용)',
    rubricCols: ['관찰 항목', '잘하고 있어요', '자라나는 중', '시작하는 중'],
    rubricNote: '학생을 줄 세우거나 점수를 매기지 않고, 수업 중 관찰한 모습을 다음 대화의 출발점으로 삼아요.',
  },
  diary: {
    kicker: 'Mood Synth · 기분 일기',
    title: '한 주 기분 일기',
    lead: '하루에 한 칸씩, 오늘의 기분을 이름·축·날씨·한 줄 메모로 남겨 보세요. 점수는 없어요.',
    dayLabel: '{n}일차',
    fields: {
      mood: '기분 이름',
      axes: '네 축 (에너지·온도·밝기·무게)',
      weather: '하늘·날씨',
      note: '한 줄 메모',
    },
  },
};

const EN: TeacherContent = {
  axisRows: [
    {
      axis: 'Energy',
      range: 'Calm ↔ Lively',
      sound: 'Tempo (50–78 BPM), melody notes per bar (1–6), slow pad swell',
      visual: 'Speed of clouds and grass sway, star twinkle, water ripples',
    },
    {
      axis: 'Warmth',
      range: 'Cool ↔ Warm',
      sound: 'Key (minor/dorian ↔ major/lydian), soft 7th/9th tensions, timbre brightness',
      visual: 'Sky colour (teal/navy ↔ orange/peach), sun and moon colour',
    },
    {
      axis: 'Brightness',
      range: 'Dark ↔ Bright',
      sound: 'Low-pass cutoff (500 Hz–6 kHz), high bell amount, noise brightness',
      visual: 'Sun/moon/horizon brightness, number of stars, mist',
    },
    {
      axis: 'Weight',
      range: 'Light ↔ Heavy',
      sound: 'Low drone (55–110 Hz), reverb length (1.2–3.5 s), noise amount',
      visual: 'Cloud/mist thickness, rain/snow particles, wave height',
    },
  ],
  questions: [
    'If you turned this mood into a colour, what would it be? Why did you choose it?',
    'How would the feeling or scene change if you moved the tempo (energy)?',
    'What happens to the sound and picture when you change the weight?',
    'What scene comes to mind when you listen to a friend’s mood?',
    'How else could you express the same mood—with paper, movement or words?',
  ],
  activitySteps: [
    'Move the four sliders in the studio to make how you feel right now. You can start from a preset.',
    'Turn on the sound and change one slider at a time. Watch how the music and scene respond.',
    'Give your mood a name, save a card PNG, or share the code with a friend.',
    'Listen to a friend’s mood and talk about it using the questions below.',
  ],
  curriculumLinks: [
    {
      subject: 'Music',
      code: '[6음02-01]',
      text: 'Listen to music and identify and distinguish its elements.',
      activity: 'Change sliders and identify changes in tempo, dynamics and timbre',
    },
    {
      subject: 'Music',
      code: '[6음03-03]',
      text: 'Create simple music using the elements of music.',
      activity: 'Use the four axes to shape tempo, key, timbre and bass for your own mood music',
    },
    {
      subject: 'Music',
      code: '[6음03-01]',
      text: 'Express feelings and ideas confidently through various media and methods.',
      activity: 'Express a mood through sound, colour, name and card, then present it',
    },
    {
      subject: 'Music',
      code: '[6음01-03]',
      text: 'Express together in various ways while considering how sounds blend.',
      activity: 'Mix a friend’s mood with yours using “Mix two moods”',
    },
    {
      subject: 'Music',
      code: '[6음03-04]',
      text: 'Create music from everyday situations or stories with an open attitude.',
      activity: 'Turn today’s mood, weather or classroom story into mood music',
    },
    {
      subject: 'Art',
      code: '[6미01-02]',
      text: 'Relate and express sensory features, feelings and thoughts found in oneself or the surroundings.',
      activity: 'Connect sound and sky colour with sensory language',
    },
    {
      subject: 'Art',
      code: '[6미02-05]',
      text: 'Freely attempt activities that integrate art with other subjects.',
      activity: 'Express moods across music, art and ethics',
    },
    {
      subject: 'Art',
      code: '[6미02-02]',
      text: 'Explore and use various expressive materials and tools, including digital media.',
      activity: 'Save a digital work as a card PNG or short video',
    },
    {
      subject: 'Ethics',
      code: '[4도01-01]',
      text: 'Explore who I am by valuing and respecting my own emotions.',
      activity: 'Notice and name your mood right now',
    },
    {
      subject: 'Ethics',
      code: '[4도02-03]',
      text: 'Understand why empathy matters and practise sharing feelings appropriately.',
      activity: 'Listen to a friend’s mood and offer empathetic words',
    },
    {
      subject: 'Ethics',
      code: '[4도02-02]',
      text: 'Explore ways to build caring relationships in everyday life.',
      activity: 'Reply to a friend’s mood link with a caring message',
    },
    {
      subject: 'Ethics',
      code: '[6도02-02]',
      text: 'Explore ways to build right relationships based on respect for diversity.',
      activity: 'Appreciate different moods and ways of expression',
    },
  ],
  curriculumSource:
    'Source: 2022 Revised National Curriculum (MOE, NCIC) achievement standards, translated from the Korean original. Grades 5–6; some ethics standards grades 3–4.',
  lessonPlan: [
    {
      time: 'Intro 5 min',
      title: 'Name today’s mood',
      detail:
        'Project Classroom mode and ask: “If today’s mood were a colour and weather, what would it be?” Connect it to the four axes.',
    },
    {
      time: 'Activity 1 · 10 min',
      title: 'Explore sliders & listen',
      detail:
        'Start from a preset, move one slider at a time, and record changes in sound and scene. Add the “Guess the mood” game to practise listening.',
    },
    {
      time: 'Activity 2 · 10 min',
      title: 'Create your mood',
      detail:
        'Each student makes a mood, names it, saves a card PNG or shares a code/QR. Mix moods with a partner using “Mix two moods”.',
    },
    {
      time: 'Share 10 min',
      title: 'Mood gallery & talk',
      detail:
        'Listen to friends’ moods and describe the scene, colour or feeling. Use the questions to respect diverse expressions.',
    },
    {
      time: 'Wrap-up 5 min',
      title: 'One-line mood note',
      detail:
        'Write one line in the studio note and save it if you like. The teacher notes exploration, expression, explanation and collaboration on the rubric.',
    },
  ],
  rubric: [
    {
      aspect: 'Exploration',
      looks: 'Finds relationships between sliders, sound and scene and adjusts them independently.',
      growing: 'Moves sliders with guidance and notices changes.',
      starting: 'Needs teacher help to try the sliders.',
    },
    {
      aspect: 'Expression',
      looks: 'Expresses their mood specifically with sound, colour and name.',
      growing: 'Recalls a mood and expresses it by changing a few axes.',
      starting: 'Uses a preset as is or cannot decide how to express the mood.',
    },
    {
      aspect: 'Explanation',
      looks: 'Explains choices using musical elements and sensory language.',
      growing: 'Tries to describe the feeling in words.',
      starting: 'Finds it hard to explain the choices.',
    },
    {
      aspect: 'Collaboration',
      looks: 'Listens respectfully and responds with empathy and care.',
      growing: 'Listens and reacts briefly to a friend’s mood.',
      starting: 'Finds it hard to pay attention to a friend’s expression.',
    },
  ],
  worksheetPrompts: [
    'Give your group’s mood a name.',
    'What values did you choose for the four axes? Why?',
    'How does this mood sound? (tempo, pitch, resonance…)',
    'What do the sky and weather look like for this mood?',
    'Write one sentence about the scene a friend’s mood brings to mind.',
    'How could you express the same mood with paper, movement or words instead of sound?',
  ],
  subjectSheets: [
    {
      id: 'science',
      subject: 'Science',
      title: 'Reading moods through sound and waves',
      lead: 'Move the sliders to observe how pitch, loudness and timbre change, and notice that sound is vibration.',
      activities: [
        {
          title: 'Observe pitch',
          detail:
            'Move the warmth slider from cool to warm and note how the melody register and feeling change as the key shifts.',
        },
        {
          title: 'Feel vibration',
          detail:
            'Place thin paper or a rubber band near the speaker, turn the sound on and watch it vibrate. Does it stop when the sound stops?',
        },
        {
          title: 'Loudness & ear care',
          detail:
            'Keep the volume low and avoid long exposure to loud sound. How does loudness relate to ear health?',
        },
      ],
      prompts: [
        'What is vibrating while sound is playing?',
        'When tempo changes, what changes: pitch, speed, or both?',
      ],
    },
    {
      id: 'korean',
      subject: 'Language Arts',
      title: 'Writing moods with sensory words',
      lead: 'Find sensory words in mood names and scene descriptions, then create your own.',
      activities: [
        {
          title: 'Find sensory words',
          detail: 'Underline words about sight, sound and touch in the generated mood name and line.',
        },
        {
          title: 'Three words for a mood',
          detail: 'Describe your mood with three adjectives and explain your choices to a friend.',
        },
        {
          title: 'One-line mood poem',
          detail: 'Look at the card scene and write a one-line poem in the mood diary worksheet.',
        },
      ],
      prompts: [
        'If you saw this mood, what colour and shape would it have?',
        'If you heard this mood, what word would come to mind?',
      ],
    },
    {
      id: 'english',
      subject: 'English',
      title: 'Emotion Words & Mood Sharing',
      lead: 'Use simple emotion adjectives and “It feels …” / “It sounds …” patterns to describe a mood and ask a friend about theirs.',
      activities: [
        {
          title: 'Word bank',
          detail:
            'Collect emotion words shown on the mood card: calm, cozy, chilly, sparkling, heavy, lazy, damp and more.',
        },
        {
          title: 'It feels / It sounds',
          detail: 'Write two sentences about your mood: “My mood feels cozy.” “It sounds warm and slow.”',
        },
        {
          title: 'Ask a friend',
          detail:
            'Interview a partner: “How does your mood feel? What colour is it?” Record their answers in the worksheet.',
        },
      ],
      prompts: [
        'Which emotion word describes your mood best? Why?',
        'How does your mood change when you move the energy slider?',
      ],
    },
  ],
  card: {
    kicker: 'Mood Synth · Music × Art × Emotion',
    title: 'Mood Synth Classroom Activity Card',
    lead: 'Use four sliders to turn today’s mood into sound and a living sky. There are no right answers and no scores—the goal is to share what you feel.',
    axesTitle: 'Four axes',
    stepsTitle: 'Activity steps (20–30 min)',
    questionsTitle: 'Questions to talk about',
    curriculumTitle: '2022 Revised Curriculum links',
    footer1:
      'How to share · Share a mood with a code (#m=…), QR or card PNG. Notes are never included in links.',
    footer2:
      'Mood Synth is a mood play for fun and expression—not medical diagnosis or therapy. · Works in the browser with no account or server.',
  },
  lesson: {
    kicker: 'Mood Synth · Lesson plan',
    title: 'Mood Synth 40-minute lesson plan',
    lead: 'A mood-expression lesson linking music, art and ethics. Project Classroom mode (#classroom) to guide the class.',
    goalsTitle: 'Lesson goals',
    goals: [
      'Understand how the four axes (energy, warmth, brightness, weight) map to sound and visuals.',
      'Express your mood with sound, colour and a name, and explain why.',
      'Listen respectfully to friends’ moods and respond with empathy and care.',
    ],
    flowTitle: 'Lesson flow',
    flowCols: ['Time', 'Step', 'Activity'],
    prepTitle: 'Materials',
    prep: [
      'Classroom computer and projector with internet (works offline after first visit)',
      'Student devices (tablet, laptop, phone) or one device per group',
      'Group worksheet, pencils',
    ],
    notesTitle: 'Notes',
    notes: [
      'Sound only starts when “Listen” is pressed. Set a low device volume before class.',
      'No accounts or personal data. Notes stay on the device and never appear in share links.',
      'Not diagnosis or therapy—never grade or score emotions.',
    ],
  },
  worksheet: {
    kicker: 'Mood Synth · Group worksheet',
    title: 'Make our group’s mood',
    lead: 'Fill in the blanks and express your group’s mood with sound and sky.',
    groupName: 'Group name',
    date: 'Date',
    moodName: 'Our mood name',
    rubricTitle: 'Observation rubric (no scores · descriptive feedback)',
    rubricCols: ['Aspect', 'Doing well', 'Growing', 'Starting'],
    rubricNote:
      'Do not rank or score students; use observations as a starting point for the next conversation.',
  },
  diary: {
    kicker: 'Mood Synth · Mood diary',
    title: 'Weekly mood diary',
    lead: 'One box a day: note your mood name, four axes, weather and a one-line note. No scores.',
    dayLabel: 'Day {n}',
    fields: {
      mood: 'Mood name',
      axes: 'Four axes (energy · warmth · brightness · weight)',
      weather: 'Sky & weather',
      note: 'One-line note',
    },
  },
};

const JA: TeacherContent = {
  axisRows: [
    {
      axis: 'エネルギー',
      range: 'おだやか ↔ 活発',
      sound: 'テンポ（50〜78 BPM）、1小節のメロディ音数（1〜6）、パッドのゆっくりした揺らぎ',
      visual: '雲と草の揺れの速さ、星のまたたき、水面の動き',
    },
    {
      axis: '温度',
      range: '冷たい ↔ あたたかい',
      sound: '調性（短調・ドリアン ↔ 長調・リディアン）、7度・9度の柔らかな響き、音色の明るさ',
      visual: '空の色（青緑・紺 ↔ オレンジ・桃色）、太陽と月の色',
    },
    {
      axis: '明るさ',
      range: '暗い ↔ 明るい',
      sound: 'ローパス（500Hz〜6kHz）、高いベルの量、ノイズの明るさ',
      visual: '太陽・月・地平線の明るさ、星の数、霧',
    },
    {
      axis: '重さ',
      range: '軽い ↔ 重い',
      sound: '低いドローン（55〜110Hz）、残響の長さ（1.2〜3.5秒）、ノイズの量',
      visual: '雲・霧の厚さ、雨・雪の粒の量、波の高さ',
    },
  ],
  questions: [
    'この気分を色にするとどんな色ですか？ なぜその色を選びましたか？',
    'テンポ（エネルギー）を変えると、どんな感情や場面になりますか？',
    '重さを変えると、音と画面はどう変わりますか？',
    '友だちが作った気分を聴いて、どんな場面が浮かびますか？',
    '同じ気分を音以外の素材（色紙・動き・言葉）で表すなら？',
  ],
  activitySteps: [
    'スタジオで4つのスライダーを動かして、今の気分を作ってみましょう。プリセットから始めてもいいです。',
    '音をオンにしてスライダーを1つずつ変え、音と画面の変化を観察します。',
    'お気に入りの気分に名前をつけ、カードPNGで保存したり共有コードで友だちに送ったりします。',
    '友だちの気分を聴いて、下の質問で感じ方や表し方を話し合います。',
  ],
  curriculumLinks: [
    {
      subject: '音楽',
      code: '[6음02-01]',
      text: '音楽を聴き、音楽の要素を知覚して区別する。',
      activity: 'スライダーを変えながら速さ・強弱・音色の変化を聴き分ける',
    },
    {
      subject: '音楽',
      code: '[6음03-03]',
      text: '音楽の要素を活用して簡単な音楽をつくる。',
      activity: '4つの軸でテンポ・調性・音色・低音を調整し、自分の気分の音楽をつくる',
    },
    {
      subject: '音楽',
      code: '[6음03-01]',
      text: '感じたことや考えをさまざまな媒体や方法で自信をもって表す。',
      activity: '気分を音・色・名前・カードで表して発表する',
    },
    {
      subject: '音楽',
      code: '[6음01-03]',
      text: '音の響き合いを考え、さまざまな方法で一緒に表す。',
      activity: '友だちの気分を受け継ぎ「2つの気分を混ぜる」で一緒に表す',
    },
    {
      subject: '音楽',
      code: '[6음03-04]',
      text: '身の回りの状況や物語から音楽をつくり、開かれた態度をもつ。',
      activity: '今日の気分・天気・教室の話を気分の音楽にする',
    },
    {
      subject: '美術',
      code: '[6미01-02]',
      text: '自分や周囲の環境から見つけた感覚的特徴・感じ・考えを結びつけて表す。',
      activity: '音と空の色を感覚的な言葉で結びつけて説明する',
    },
    {
      subject: '美術',
      code: '[6미02-05]',
      text: '美術と他教科の内容や方法を自由に融合して試す。',
      activity: '音楽・美術・道徳をまたぐ気分表現',
    },
    {
      subject: '美術',
      code: '[6미02-02]',
      text: 'デジタルメディアなど多様な表現材料や道具を探して制作に生かす。',
      activity: '気分カードPNGや映像でデジタル作品を残す',
    },
    {
      subject: '道徳',
      code: '[4도01-01]',
      text: '自分の感情を大切にし尊重する態度から、自分が誰かを探求する。',
      activity: '今の自分の気分に気づき、名前をつける',
    },
    {
      subject: '道徳',
      code: '[4도02-03]',
      text: '共感が必要な理由を理解し、相手や状況に応じて感情を分かち合う方法を探る。',
      activity: '友だちの気分を聴いて共感の言葉を交わす',
    },
    {
      subject: '道徳',
      code: '[4도02-02]',
      text: '友だち同士の思いやりを理解し、日常で思いやりのある関係を築く方法を探る。',
      activity: '友だちの気分リンクに思いやりの言葉で返す',
    },
    {
      subject: '道徳',
      code: '[6도02-02]',
      text: '偏見が生じる理由を探り、多様性を尊重した関わり方の実践を探る。',
      activity: '異なる気分や表し方を尊重して鑑賞する',
    },
  ],
  curriculumSource:
    '出典：2022改訂教育課程（教育部告示、NCIC）達成基準の原文を韓国語から翻訳。小学5〜6年中心、道徳の一部は3〜4年。',
  lessonPlan: [
    {
      time: '導入 5分',
      title: '今日の気分を思い出す',
      detail:
        '授業モードをプロジェクターで表示し、「今の気分を色と天気で表すなら？」と問いかけ、4つの軸（エネルギー・温度・明るさ・重さ）と結びつけます。',
    },
    {
      time: '活動1・10分',
      title: 'スライダーを探る',
      detail:
        'プリセットから始め、スライダーを1つずつ変えて音と画面の変化を記録します。「友だちの気分当てゲーム」で聴く力を育てます。',
    },
    {
      time: '活動2・10分',
      title: '自分の気分を作る',
      detail:
        '一人ずつ気分を作って名前をつけ、カードPNGや共有コード（QR）で友だちに分けます。友だちの気分と「2つの気分を混ぜる」で一緒に表します。',
    },
    {
      time: '鑑賞・共有 10分',
      title: '気分ギャラリーと対話',
      detail:
        '友だちの気分を聴いて、浮かぶ場面・色・感情を話し合います。質問カードで表現の多様性を尊重します。',
    },
    {
      time: 'まとめ 5分',
      title: '今日の気分をひとこと',
      detail:
        'スタジオのメモに授業で残った気分を一言書いて保存します。教師は観察ルーブリックで探求・表現・説明・協働を記録します。',
    },
  ],
  rubric: [
    {
      aspect: '探求',
      looks: 'スライダーと音・画面の関係を自分で見つけて調整する。',
      growing: '案内に従ってスライダーを動かし、変化に気づく。',
      starting: 'スライダーを動かすのに教師の助けが必要。',
    },
    {
      aspect: '表現',
      looks: '自分の気分を音・色・名前で具体的に表す。',
      growing: '気分を思い出し、いくつかの軸を変えて表す。',
      starting: 'プリセットをそのまま使うか、表し方を決められない。',
    },
    {
      aspect: '説明',
      looks: 'なぜそう設定したかを音楽の要素と感覚的な言葉で説明する。',
      growing: '感じを言葉で説明しようとする。',
      starting: '設定の理由を言葉で表しにくい。',
    },
    {
      aspect: '協働',
      looks: '友だちの気分を尊重して聴き、共感と配慮の言葉で応答する。',
      growing: '友だちの気分を聴いて簡単に反応する。',
      starting: '友だちの表現に関心を持ちにくい。',
    },
  ],
  worksheetPrompts: [
    'グループの気分に名前をつけましょう。',
    '4つの軸（エネルギー・温度・明るさ・重さ）はどんな値にしましたか？ その理由は？',
    'この気分の音はどんな感じですか？（速さ、高さ、響きなど）',
    'この気分の空と天気はどんな様子ですか？',
    '友だちの気分を聴いて浮かんだ場面を一文で書きましょう。',
    '同じ気分を音の代わりに色紙・動き・言葉で表すならどうしますか？',
  ],
  subjectSheets: [
    {
      id: 'science',
      subject: '理科',
      title: '音と波で気分を読む',
      lead: 'スライダーを動かしながら音の高さ・大きさ・音色の変化を観察し、音が振動であることを確かめます。',
      activities: [
        {
          title: '高さを観察',
          detail:
            '温度スライダーを冷たいからあたたかいへ動かし、調性が変わるときのメロディの高さと感じの変化を書き留めます。',
        },
        {
          title: '振動を感じる',
          detail:
            'スピーカーの近くに薄い紙や輪ゴムを置き、音を出して振動を見ます。音が止まると振動も止まるか確認します。',
        },
        {
          title: '音の大きさと耳の保護',
          detail:
            '音量は低く保ち、長時間大きな音を聴かないようにします。音の大きさと耳の健康はどう関係するでしょう？',
        },
      ],
      prompts: [
        '音が出ている間、何が振動していますか？',
        'テンポを変えると、音の高さと速さのどちらが変わりますか？',
      ],
    },
    {
      id: 'korean',
      subject: '国語',
      title: '感覚形容詞で気分を書く',
      lead: '気分の名前や場面の説明から感覚を表す言葉を見つけ、自分の言葉で気分を表します。',
      activities: [
        {
          title: '感覚の言葉を探す',
          detail: '自動で作られた気分の名前と文から、目・耳・肌で感じる言葉を見つけて線を引きます。',
        },
        {
          title: '3つの言葉で気分を書く',
          detail: '今の気分を形容詞3つで表し、なぜその言葉を選んだか友だちに説明します。',
        },
        { title: '気分の一行詩', detail: 'カードの場面を見て一行詩を作り、気分日記ワークシートに書きます。' },
      ],
      prompts: [
        'この気分を目で見ると、どんな色と形ですか？',
        'この気分を音で聴くと、どんな言葉が浮かびますか？',
      ],
    },
    {
      id: 'english',
      subject: 'English',
      title: 'Emotion Words & Mood Sharing',
      lead: 'Use simple emotion adjectives and “It feels …” / “It sounds …” patterns to describe a mood and ask a friend about theirs.',
      activities: [
        {
          title: 'Word bank',
          detail:
            'Collect emotion words shown on the mood card: calm, cozy, chilly, sparkling, heavy, lazy, damp and more.',
        },
        {
          title: 'It feels / It sounds',
          detail: 'Write two sentences about your mood: “My mood feels cozy.” “It sounds warm and slow.”',
        },
        {
          title: 'Ask a friend',
          detail:
            'Interview a partner: “How does your mood feel? What colour is it?” Record their answers in the worksheet.',
        },
      ],
      prompts: [
        'Which emotion word describes your mood best? Why?',
        'How does your mood change when you move the energy slider?',
      ],
    },
  ],
  card: {
    kicker: 'Mood Synth · 音楽 × 美術 × 感情表現',
    title: 'Mood Synth 教室活動カード',
    lead: '4つのスライダーで今日の気分を音と空で表しましょう。正解も点数もなく、感じたことを分かち合うことが目標です。',
    axesTitle: '4つの軸',
    stepsTitle: '活動の流れ（20〜30分）',
    questionsTitle: '話し合う質問',
    curriculumTitle: '2022改訂教育課程 達成基準との連携',
    footer1:
      '分け合い方 · 友だちの気分は共有コード（#m=…）・QR・カードPNGで送れます。リンクにメモは入りません。',
    footer2:
      'Mood Synth は楽しさと表現のための気分あそびで、医学的な診断や治療ではありません。 · アカウント・サーバーなしでブラウザだけで動きます。',
  },
  lesson: {
    kicker: 'Mood Synth · 指導案',
    title: 'Mood Synth 40分指導案',
    lead: '音楽・美術・道徳をつなぐ気分表現の授業です。プロジェクターに授業モード（#classroom）を表示すると進めやすくなります。',
    goalsTitle: '授業の目標',
    goals: [
      '4つの軸（エネルギー・温度・明るさ・重さ）が音と画面のどんな要素に変わるか理解する。',
      '自分の気分を音・色・名前で表し、その理由を話す。',
      '友だちの気分表現を尊重して聴き、共感と配慮の言葉で応答する。',
    ],
    flowTitle: '授業の流れ',
    flowCols: ['時間', '段階', '活動内容'],
    prepTitle: '準備物',
    prep: [
      'インターネットにつながる教室のPC・プロジェクター（初回以降はオフラインでも動作）',
      '児童用端末（タブレット・ノートPC・スマホ）またはグループに1台',
      'グループ活動シート、筆記用具',
    ],
    notesTitle: '運営の注意',
    notes: [
      '音は「気分を聴く」を押したときだけ鳴ります。授業前に端末の音量を低めにしてください。',
      'アカウントや個人情報は集めません。メモは端末にのみ保存され、共有リンクに入りません。',
      '医学的な診断・治療ではないため、感情を評価したり点数化したりしません。',
    ],
  },
  worksheet: {
    kicker: 'Mood Synth · グループ活動シート',
    title: '私たちのグループの気分づくり',
    lead: '空欄を埋めながら、グループの気分を音と空で表してみましょう。',
    groupName: 'グループ名',
    date: '日付',
    moodName: 'グループの気分の名前',
    rubricTitle: '観察ルーブリック（点数なし・記述フィードバック用）',
    rubricCols: ['観察項目', 'よくできている', '育っている途中', '始めたばかり'],
    rubricNote: '児童を順位づけたり点数化したりせず、授業中の観察を次の対話の出発点にします。',
  },
  diary: {
    kicker: 'Mood Synth · 気分日記',
    title: '1週間の気分日記',
    lead: '1日1マス、今日の気分を名前・4つの軸・天気・ひとことメモで残しましょう。点数はありません。',
    dayLabel: '{n}日目',
    fields: {
      mood: '気分の名前',
      axes: '4つの軸（エネルギー・温度・明るさ・重さ）',
      weather: '空・天気',
      note: 'ひとことメモ',
    },
  },
};

export const TEACHER_CONTENT: Record<Locale, TeacherContent> = { ko: KO, en: EN, ja: JA };

export function getTeacherContent(locale: Locale): TeacherContent {
  return TEACHER_CONTENT[locale] ?? KO;
}

/** 기존 모듈 호환용(한국어 기본). */
export const TEACHER_AXIS_ROWS: TeacherAxisRow[] = KO.axisRows;
export const TEACHER_QUESTIONS: string[] = KO.questions;
export const ACTIVITY_STEPS: string[] = KO.activitySteps;
export const CURRICULUM_LINKS: CurriculumLink[] = KO.curriculumLinks;
export const CURRICULUM_SOURCE = KO.curriculumSource;
export const LESSON_PLAN: LessonStep[] = KO.lessonPlan;
export const OBSERVATION_RUBRIC: RubricRow[] = KO.rubric;
export const WORKSHEET_PROMPTS: string[] = KO.worksheetPrompts;
