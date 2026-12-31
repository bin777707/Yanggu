/// 日记模板：点选后插入正文，可继续修改
class DiaryTemplate {
  const DiaryTemplate({required this.name, required this.hint, required this.icon, required this.body});

  final String name;
  final String hint;
  final String icon; // assets/emoji 下的 Fluent 图标名
  final String body;
}

const List<DiaryTemplate> diaryTemplates = [
  DiaryTemplate(
    name: '今日三件小事',
    hint: '把开心的小事留下来',
    icon: 'seedling',
    body: '今天让我开心的三件小事：\n1. \n2. \n3. ',
  ),
  DiaryTemplate(
    name: '感恩记录',
    hint: '想一想今天被谁照顾过',
    icon: 'smiling-face-with-hearts',
    body: '今天我想感谢：\n· 人：\n· 事：\n· 自己：',
  ),
  DiaryTemplate(
    name: '睡前复盘',
    hint: '三行写完，放下今天',
    icon: 'sleeping-face',
    body: '今天最满意的一件事：\n今天最辛苦的一件事：\n明天想做的一件小事：',
  ),
  DiaryTemplate(
    name: '心情打卡',
    hint: '给情绪起个名字',
    icon: 'thinking-face',
    body: '现在的心情用一个词形容：\n这个情绪从哪里来：\n我需要的一点照顾是：',
  ),
  DiaryTemplate(
    name: '旅行手记',
    hint: '地点、风景与美食',
    icon: 'sun',
    body: '地点：\n天气：\n看到的风景：\n吃到的美食：\n最想留住的瞬间：',
  ),
  DiaryTemplate(
    name: '读书笔记',
    hint: '记下一句打动你的话',
    icon: 'herb',
    body: '书名：\n今天读到的一句话：\n我的感想：',
  ),
  DiaryTemplate(
    name: '周计划',
    hint: '本周一件重要的事',
    icon: 'evergreen-tree',
    body: '本周最重要的一件事：\n想养成的一个好习惯：\n想给自己的一份礼物：',
  ),
  DiaryTemplate(
    name: '散步随记',
    hint: '走一走，看见身边的小事',
    icon: 'leaf-fluttering-in-wind',
    body: '路线：\n路上的声音与气味：\n停下来注意到的一件小事：',
  ),
  DiaryTemplate(
    name: '运动打卡',
    hint: '动一动，身体会记得',
    icon: 'person-running',
    body: '今天的运动：\n时长与强度：\n身体的感受：\n下次想试的一项：',
  ),
  DiaryTemplate(
    name: '饮食记录',
    hint: '吃了什么，感觉如何',
    icon: 'bowl-with-spoon',
    body: '早餐：\n午餐：\n晚餐：\n加餐或饮品：\n吃完后的感觉：',
  ),
  DiaryTemplate(
    name: '学习复盘',
    hint: '今天学到了什么',
    icon: 'books',
    body: '今天学了：\n最有收获的一点：\n卡住的地方：\n明天的第一步：',
  ),
  DiaryTemplate(
    name: '早起计划',
    hint: '为新的一天定个小目标',
    icon: 'sunrise',
    body: '今天最重要的一件事：\n今天想照顾好的一件事：\n早饭想吃：',
  ),
  DiaryTemplate(
    name: '独处时光',
    hint: '一个人的时间，做了什么',
    icon: 'potted-plant',
    body: '这段独处我做了：\n让我放松的一件事：\n想对自己说的一句话：',
  ),
];
