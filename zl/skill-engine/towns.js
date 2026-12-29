// Four measures of the services available from a layout. These are scores,
// not inventories that grow each time a preview runs.
export const metrics = ['给养', '营造', '商贸', '宜居']

const empty = () => Object.fromEntries(metrics.map((key) => [key, 0]))
function add(target, values) {
  for (const key of metrics) target[key] += values[key] ?? 0
  return target
}

const adjacent = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) === 1

// Two different copies of B cannot bridge A and C. Find one connected
// set with exactly one physical building for each role in the recipe.
function match(ids, byId) {
  const candidates = ids.map((id) => byId.get(id))
  if (candidates.some((group) => !group)) return
  for (const a of candidates[0]) {
    for (const b of candidates[1]) {
      const ab = adjacent(a, b)
      if (ids.length === 2) {
        if (ab) return [a, b]
        continue
      }
      for (const c of candidates[2]) {
        const ac = adjacent(a, c),
          bc = adjacent(b, c)
        if (ab ? ac || bc : ac && bc) return [a, b, c]
      }
    }
  }
}

export function evaluateTown(town, placements) {
  if (!towns.includes(town)) throw new Error('请选择已有的场景。')
  if (!Array.isArray(placements) || placements.length > 49)
    throw new Error('建筑布局最多容纳 49 座建筑。')
  const catalogue = new Map(town.buildings.map((b) => [b.id, b]))
  const base = empty(),
    bonus = empty(),
    active = []
  const board = Array(49)
  for (const p of placements) {
    if (!p || !catalogue.has(p.id)) throw new Error('布局中含有不属于当前场景的建筑。')
    const { id, x, z } = p
    if (![x, z].every((n) => Number.isInteger(n) && n >= 0 && n < 7))
      throw new Error('位置必须是 0 至 6 的整数。')
    const index = z * 7 + x
    if (board[index]) throw new Error('同一格不能重复放置建筑。')
    board[index] = { id, x, z }
    add(base, catalogue.get(id).base)
  }
  // Visit cells in map order so importing the same layout in a different
  // sequence always highlights the same representatives.
  const byId = new Map()
  for (const cell of board) {
    if (!cell) continue
    if (!byId.has(cell.id)) byId.set(cell.id, [])
    byId.get(cell.id).push(cell)
  }
  for (const link of town.links) {
    const cells = match(link.ids, byId)
    if (!cells) continue
    active.push({ link, cells })
    add(bonus, link.bonus)
  }
  return { base, bonus, total: add({ ...base }, bonus), active }
}

// Each building has a stable local key. Prefixing keys here keeps layouts,
// starter maps and proximity rules in the same codebook.
function scene(id, name, subtitle, description, groups, rules, map) {
  const key = (short) => id + '-' + short
  const buildings = Object.entries(groups).flatMap(([category, rows]) =>
    rows.map(([form, name, variant, effect, base]) => ({
      id: key(form),
      name,
      category,
      form,
      variant,
      effect,
      base,
    })),
  )
  const links = rules.map(([name, list, effect, bonus]) => ({
    name,
    ids: list.split(' ').map(key),
    effect,
    bonus,
  }))
  const starter = map.map(([short, x, z]) => ({ id: key(short), x, z }))
  return { id, name, subtitle, description, buildings, links, starter }
}

const river = scene(
  'river',
  '江南水乡',
  '水巷与丝市',
  '一条河既灌田也运丝。把工坊沿埠头排开，或为戏台和茶客留一段安静的水巷。',
  {
    水土农桑: [
      ['farm', '桑基稻田', 0, '桑叶饲蚕，低畦收稻。', { 给养: 4 }],
      ['bath', '鱼塘', 2, '塘底蓄泥，水面养鱼。', { 给养: 3, 宜居: 1 }],
      ['well', '青石井', 1, '为街坊供应日常饮水。', { 给养: 2, 宜居: 2 }],
      ['wind', '风力提水车', 3, '借风把低渠水提到田埂。', { 营造: 3 }],
      ['stable', '水牛棚', 2, '养耕牛，备春耕畜力。', { 给养: 2, 营造: 1 }],
      ['store', '漕粮仓', 0, '架空粮垛，防住梅雨返潮。', { 给养: 3, 商贸: 1 }],
    ],
    匠作丝行: [
      ['mill', '水碓米坊', 0, '用落水带动木杵舂米。', { 营造: 2, 给养: 2 }],
      ['yard', '缫丝作坊', 2, '煮茧抽丝，绕成素绞。', { 营造: 3, 商贸: 1 }],
      ['kiln', '青瓷窑', 1, '烧制薄胎碗盏。', { 营造: 3 }],
      ['forge', '船钉铺', 3, '打制耐水船钉与铁箍。', { 营造: 4 }],
      ['hall', '丝商会馆', 1, '替各家丝行查验成色。', { 商贸: 4 }],
      ['archive', '藏版楼', 0, '保存花样木版和刻本。', { 宜居: 2, 营造: 1 }],
    ],
    津渡河防: [
      ['tower', '镇水塔', 2, '塔身刻水尺，示警汛情。', { 宜居: 3, 营造: 1 }],
      ['gate', '水关门楼', 1, '分流进出水巷的船队。', { 商贸: 2, 宜居: 1 }],
      ['dock', '乌篷船埠', 0, '让货船靠岸换装。', { 商贸: 4 }],
      ['beacon', '引航灯塔', 2, '雾夜标出浅滩边界。', { 商贸: 2, 宜居: 2 }],
      ['observatory', '观潮台', 3, '记录潮头到达时辰。', { 营造: 2, 宜居: 1 }],
      ['shrine', '河伯祠', 0, '船家在此合资赈济水患。', { 宜居: 3 }],
    ],
    水巷人家: [
      ['house', '水巷民居', 1, '屋后临河，屋前可晾晒。', { 宜居: 4 }],
      ['shop', '早茶铺', 2, '清早供应粥点。', { 给养: 1, 商贸: 2 }],
      ['garden', '梅花坞', 3, '以梅树遮荫固岸。', { 宜居: 3 }],
      ['pavilion', '听雨亭', 1, '为过桥行人挡风避雨。', { 宜居: 2, 商贸: 1 }],
      ['tent', '戏班篷', 0, '供流动戏班歇脚排练。', { 宜居: 2, 商贸: 1 }],
      ['arena', '庙会广场', 2, '逢集容纳小贩和游人。', { 商贸: 3, 宜居: 1 }],
    ],
  },
  [
    ['桑塘还肥', 'farm bath', '塘泥肥田，桑叶余料喂鱼。', { 给养: 4 }],
    ['风车灌田', 'wind farm', '水车直接接田沟，旱季也能补水。', { 给养: 3 }],
    ['牛耕深翻', 'stable farm', '省去赶牛过河的工时。', { 给养: 2, 营造: 1 }],
    ['新米入仓', 'mill store', '米袋少一次驳运，雨天也能收仓。', { 给养: 3 }],
    ['鲜茧成丝', 'farm yard', '桑园晨收的茧当天就能下锅。', { 营造: 3 }],
    ['丝行定价', 'yard hall', '丝绞当场验货，免去压价。', { 商贸: 4 }],
    ['版印花绸', 'archive yard', '照旧版复刻花样，接到新订单。', { 商贸: 3 }],
    ['雨前修船', 'forge dock', '船钉随取随换，夜间敲打扰民。', { 营造: 2, 商贸: 2, 宜居: -1 }],
    ['茶楼换盏', 'kiln shop', '零散窑货也能当茶具出售。', { 商贸: 3 }],
    ['水尺报潮', 'tower observatory', '潮时对照塔身刻度，可提前撤货。', { 宜居: 3 }],
    ['夜航入关', 'gate beacon', '按灯色放船，水关可加开夜班。', { 商贸: 3 }],
    ['邻里分水', 'well house', '巷口少走一趟挑水路。', { 宜居: 3 }],
    ['井水煮茶', 'well shop', '茶铺用井水，省下买水钱。', { 商贸: 2, 给养: 1 }],
    ['梅坞听雨', 'garden pavilion', '亭廊借景，游人多留半日。', { 宜居: 3 }],
    ['水神出巡', 'shrine arena', '巡河仪仗有了集结场地。', { 宜居: 2, 商贸: 1 }],
    ['水乡开戏', 'tent arena', '夜戏引来摊贩，也带来喧闹。', { 商贸: 4, 宜居: -1 }],
    ['稻米直供', 'farm mill store', '稻谷沿短渠送进米坊，成米就地封仓。', { 给养: 4, 商贸: 2 }],
    ['丝路下江', 'yard hall dock', '缫丝、验级、装船在一次涨潮内完成。', { 商贸: 6 }],
    ['潮灯引船', 'observatory beacon dock', '观潮人升灯报信，船队赶上满潮靠泊。', { 宜居: 2, 商贸: 3 }],
    ['汛前开关', 'tower gate shrine', '塔上报水，祠中召人，水关赶在涨潮前疏船。', { 宜居: 5 }],
    ['茶戏连场', 'shop tent pavilion', '茶客从亭中听戏，散场后续开夜茶。', { 商贸: 3, 宜居: 2 }],
  ],
  [
    ['wind', 0, 2],
    ['farm', 1, 2],
    ['bath', 1, 1],
    ['mill', 2, 1],
    ['store', 3, 1],
    ['yard', 2, 3],
    ['hall', 3, 3],
    ['dock', 4, 4],
    ['forge', 5, 4],
    ['kiln', 5, 2],
    ['well', 3, 5],
    ['shop', 2, 5],
    ['house', 4, 5],
  ],
)

const dune = scene(
  'dune',
  '赤沙绿洲',
  '泉井与驼铃',
  '让泉水先走荫廊还是先入驼圈？商队能带来远方的货，也会分走珍贵的饮水。',
  {
    泉渠田园: [
      ['well', '坎井', 2, '从沙层下的暗渠提取清水。', { 给养: 4 }],
      ['bath', '蓄水池', 0, '存下短雨，供旱季分用。', { 给养: 3, 宜居: 1 }],
      ['farm', '椰枣园', 1, '采收耐储存的甜枣。', { 给养: 4 }],
      ['garden', '荫廊花园', 2, '密植藤蔓，遮住正午烈日。', { 宜居: 4 }],
      ['mill', '驼力石磨', 3, '用畜力把谷粒磨成粗面。', { 给养: 2, 营造: 1 }],
      ['wind', '风磨塔', 1, '以高处劲风驱动磨盘。', { 营造: 3, 给养: 1 }],
    ],
    商旅驿路: [
      ['stable', '驼圈', 0, '为负重骆驼卸鞍休养。', { 商贸: 2, 给养: 1 }],
      ['gate', '商道关门', 3, '按通行凭据登记商队。', { 商贸: 3 }],
      ['tower', '驼铃望楼', 1, '远眺沙墙，向驿站示警。', { 宜居: 2, 商贸: 1 }],
      ['tent', '行商大帐', 2, '铺开异域样货，接洽买主。', { 商贸: 4 }],
      ['beacon', '沙海烽台', 0, '燃烽为迷路的脚队指向。', { 宜居: 2, 商贸: 2 }],
      ['dock', '盐湖栈台', 3, '把盐包送过松软的湖岸。', { 营造: 1, 商贸: 2 }],
    ],
    沙市百工: [
      ['yard', '织毯工场', 1, '织出遮沙挡风的厚毯。', { 营造: 3, 商贸: 1 }],
      ['kiln', '琉璃窑', 3, '熔砂烧出透光的彩片。', { 营造: 4 }],
      ['forge', '铜器铺', 2, '锤出接缝严密的铜壶。', { 营造: 3 }],
      ['shop', '香料摊', 0, '分装藏红花与豆蔻。', { 商贸: 3 }],
      ['hall', '议价厅', 2, '公示当日货价与标准砝码。', { 商贸: 3, 宜居: 1 }],
      ['arena', '拍卖场', 1, '让整批货物公开竞价。', { 商贸: 4 }],
    ],
    星夜巷陌: [
      ['house', '泥砖客舍', 3, '厚墙隔开白昼酷热。', { 宜居: 4 }],
      ['shrine', '月泉神殿', 1, '主持按户取水的仪式。', { 宜居: 3, 给养: 1 }],
      ['pavilion', '歇脚亭', 0, '挡住风沙，供旅人小憩。', { 宜居: 3 }],
      ['observatory', '辨星台', 2, '观测星位，辨明北向。', { 营造: 2, 商贸: 1 }],
      ['archive', '舆图楼', 3, '存放泉眼位置和商道里程。', { 营造: 2, 商贸: 2 }],
      ['store', '地窖粮仓', 1, '利用地下凉气保存面粮。', { 给养: 3 }],
    ],
  },
  [
    ['暗渠入池', 'well bath', '夜间补水，减少白日曝晒。', { 给养: 4 }],
    ['荫下藏水', 'garden bath', '藤架为池沿挡光，水汽也使廊下凉爽。', { 给养: 2, 宜居: 2 }],
    ['枣林滴灌', 'farm well', '引细流直抵树根。', { 给养: 3 }],
    ['余枣封窖', 'farm store', '落枣当天拣净，入窖慢藏。', { 给养: 3 }],
    ['水契分配', 'shrine well', '取水凭契排队，少起争执。', { 宜居: 3 }],
    ['驼队补水', 'stable bath', '驼队多走一程，居民储水减少。', { 商贸: 5, 给养: -2 }],
    ['卸鞍推磨', 'stable mill', '歇脚的驼队轮流推磨换面。', { 给养: 2, 营造: 2 }],
    ['昼夜轮磨', 'wind mill', '有风用风，无风用驼，磨坊少停工。', { 营造: 4 }],
    ['风沙闭关', 'tower gate', '望楼挥旗，关门及时挡沙。', { 宜居: 3 }],
    ['夜路接力', 'tower beacon', '远处望楼中继烽火，扩大引路范围。', { 商贸: 3 }],
    ['客舍挂毯', 'yard house', '厚毯代替门帘，夜里少散热。', { 宜居: 3 }],
    ['铜框琉璃', 'forge kiln', '铜条包边，薄玻璃可长途运输。', { 营造: 2, 商贸: 2 }],
    ['秤平货清', 'hall arena', '竞买前复称，减少退单。', { 商贸: 3 }],
    ['香料拼箱', 'shop tent', '用小包香料填满商队空箱。', { 商贸: 4 }],
    ['廊亭纳凉', 'pavilion garden', '藤荫连到亭下，行人免受暴晒。', { 宜居: 3 }],
    ['星位校图', 'observatory archive', '按实测星位纠正旧图误差。', { 营造: 3 }],
    ['盐路开市', 'dock tent arena', '盐包从湖岸直入市集，驮运扬尘。', { 商贸: 6, 宜居: -1 }],
    ['星火归途', 'observatory archive beacon', '将星图上的安全路线译成夜间灯号。', { 商贸: 4, 宜居: 2 }],
    ['枣饼干粮', 'farm mill store', '枣泥和面压成饼，窖藏后可随队远行。', { 给养: 4, 商贸: 2 }],
    ['凉亭茶歇', 'shop pavilion house', '客舍以豆蔻茶招待停歇的旅人。', { 商贸: 3, 宜居: 2 }],
    ['引风鼓炉', 'wind kiln forge', '风磨转轴带动风箱，昼夜赶工会扬起窑灰。', { 营造: 6, 宜居: -1 }],
  ],
  [
    ['archive', 1, 1],
    ['observatory', 2, 1],
    ['beacon', 1, 2],
    ['tower', 0, 3],
    ['garden', 3, 2],
    ['bath', 3, 3],
    ['well', 4, 3],
    ['shrine', 5, 2],
    ['farm', 5, 4],
    ['stable', 2, 4],
    ['tent', 2, 5],
    ['arena', 3, 5],
    ['dock', 4, 5],
  ],
)

const snow = scene(
  'snow',
  '雪岭矿镇',
  '炉火与冰脉',
  '矿石沿缆索下山，炉渣余热送进暖棚。让炭窑靠近工场能省脚力，却会让雪地蒙灰。',
  {
    采掘冶炼: [
      ['tower', '矿井架', 3, '从深井吊起矿筐。', { 营造: 4 }],
      ['yard', '洗矿场', 0, '冲净矿砂里的浮土。', { 营造: 3 }],
      ['forge', '铁砧坊', 1, '把铁坯锻成矿镐。', { 营造: 3, 商贸: 1 }],
      ['kiln', '炭窑', 0, '把废木烧成耐燃的炭。', { 营造: 3, 给养: 1 }],
      ['tent', '勘探营帐', 3, '为探脉队存放岩样。', { 营造: 2, 宜居: 1 }],
      ['archive', '矿图馆', 1, '标注矿脉走向与废巷。', { 营造: 3 }],
    ],
    林场索道: [
      ['mill', '锯木坊', 1, '将原木剖成承重方材。', { 营造: 3 }],
      ['garden', '针叶苗圃', 0, '培育山坡补植的树苗。', { 宜居: 3, 营造: 1 }],
      ['dock', '缆车栈台', 1, '给索道货筐换挂卸货。', { 商贸: 4 }],
      ['wind', '风动绞盘', 2, '山口劲风拉动绞索。', { 营造: 3 }],
      ['gate', '雪隘关', 0, '清点过隘的雪橇与货物。', { 商贸: 3, 宜居: 1 }],
      ['shop', '皮货铺', 1, '裁制保暖的皮手套。', { 商贸: 3 }],
    ],
    越冬补给: [
      ['farm', '暖棚菜畦', 3, '封住地温，冬季也能采菜。', { 给养: 4 }],
      ['well', '融雪井', 0, '接住屋脊流下的雪水。', { 给养: 3 }],
      ['store', '冰窖', 2, '用冰层长存肉类。', { 给养: 4 }],
      ['hall', '矿工食堂', 3, '给下井的工人供应热汤。', { 给养: 2, 宜居: 2 }],
      ['house', '松木长屋', 0, '共用壁炉，供矿工轮休。', { 宜居: 4 }],
      ['bath', '温泉浴池', 1, '引地热缓解长途疲惫。', { 宜居: 3 }],
    ],
    雪线守望: [
      ['observatory', '测雪台', 0, '量积雪深度，标记危险坡面。', { 宜居: 2, 营造: 1 }],
      ['beacon', '雪线灯台', 1, '在白雾里照出雪路。', { 宜居: 2, 商贸: 1 }],
      ['stable', '雪橇犬舍', 3, '饲养追踪雪下气味的犬队。', { 商贸: 2, 宜居: 2 }],
      ['pavilion', '避雪亭', 3, '给山路行人留一处背风地。', { 宜居: 3 }],
      ['arena', '冰场', 0, '让镇民练习冰上牵引。', { 宜居: 3, 商贸: 1 }],
      ['shrine', '山灵祠', 2, '下井前集合点名，登记归期。', { 宜居: 3 }],
    ],
  },
  [
    ['岩芯归档', 'tent archive', '岩样逐块对上采样位置。', { 营造: 3 }],
    ['避开旧巷', 'tower archive', '照图避开旧采空区，减少塌方。', { 营造: 2, 宜居: 2 }],
    ['井口选矿', 'tower yard', '废石留在井口，节省转运。', { 营造: 3 }],
    ['风力提矿', 'wind tower', '顺风代替人力提升矿筐。', { 营造: 4 }],
    ['山货下行', 'dock gate', '到站即验货，减少关前积压。', { 商贸: 4 }],
    ['锯屑烧炭', 'mill kiln', '木屑就地成炭，窑烟飘过林场。', { 营造: 4, 宜居: -1 }],
    ['补林育材', 'mill garden', '伐后补植，坡地重新挡风。', { 营造: 2, 宜居: 2 }],
    ['地热暖棚', 'bath farm', '浴池回水沿畦底送暖。', { 给养: 4 }],
    ['冰窖补冰', 'well store', '井水浅盘冻成新冰，填补冰层。', { 给养: 3 }],
    ['换班热餐', 'hall house', '夜班出门就有热汤。', { 给养: 2, 宜居: 2 }],
    ['雪夜寻人', 'beacon stable', '犬队循灯线往返搜寻。', { 宜居: 4 }],
    ['雪线封路', 'observatory gate', '雪深超标就封隘，安全却耽搁货运。', { 宜居: 5, 商贸: -1 }],
    ['亭中御寒', 'shop pavilion', '铺子在亭里借出应急皮衣。', { 宜居: 2, 商贸: 1 }],
    ['冰上试橇', 'arena stable', '犬队在平冰练习转弯和制动。', { 商贸: 3 }],
    ['归班报平安', 'shrine tower', '交班时按名册核对出井人数。', { 宜居: 3 }],
    ['余热化雪', 'forge well', '炉旁铜管输送余热，加快融雪。', { 给养: 3 }],
    ['索道运矿', 'tower wind dock', '绞盘接通矿井与栈台，空筐上山、满筐下山。', { 商贸: 4, 营造: 2 }],
    ['矿镐回炉', 'yard kiln forge', '洗净的矿料就近配炭修镐，锻锤日夜不停。', { 营造: 6, 宜居: -1 }],
    ['山地冬宴', 'store farm hall', '窖藏肉配鲜菜，越冬食谱更齐全。', { 给养: 3, 宜居: 2 }],
    ['风雪救援', 'observatory beacon pavilion', '测雪员用灯号把旅人引进避雪亭。', { 宜居: 5 }],
    ['勘探远行', 'tent stable shop', '勘探队裹上皮袄，乘犬橇到更远的矿区。', { 营造: 3, 商贸: 2 }],
  ],
  [
    ['tent', 1, 1],
    ['archive', 2, 2],
    ['tower', 3, 3],
    ['wind', 4, 2],
    ['dock', 5, 2],
    ['gate', 5, 1],
    ['mill', 0, 3],
    ['kiln', 1, 3],
    ['forge', 1, 4],
    ['yard', 2, 3],
    ['well', 2, 5],
    ['house', 4, 5],
    ['hall', 5, 4],
  ],
)

const sky = scene(
  'sky',
  '云海仙山',
  '星轨与御风',
  '山门立在浮云之上。星光照亮归途，风轮送飞舟起航，剑池里的余水还能养出药草。',
  {
    山门传习: [
      ['gate', '天门', 2, '为上山问道的访客引路。', { 商贸: 2, 宜居: 1 }],
      ['hall', '传道殿', 0, '开坛讲授山中技艺。', { 营造: 2, 宜居: 2 }],
      ['archive', '藏经阁', 2, '校勘保存历代手卷。', { 营造: 3 }],
      ['arena', '演武坪', 3, '为门生提供空旷练剑场。', { 宜居: 2, 营造: 1 }],
      ['house', '栖云居', 2, '供修习者静坐休息。', { 宜居: 4 }],
      ['tower', '悬铃塔', 0, '风铃报时，提醒山众作息。', { 宜居: 3 }],
    ],
    灵植丹药: [
      ['well', '露井', 3, '以玉盘收集夜露。', { 给养: 4 }],
      ['farm', '药圃', 2, '分畦栽种山中药草。', { 给养: 3, 商贸: 1 }],
      ['garden', '鹤庭', 1, '为灵鹤留出栖息的松荫。', { 宜居: 4 }],
      ['stable', '灵鹿苑', 1, '温养灵鹿，收集脱落的鹿角。', { 给养: 2, 商贸: 1 }],
      ['kiln', '丹炉', 2, '以文火炼制草药丸。', { 给养: 3, 营造: 1 }],
      ['shop', '药茶摊', 3, '给山道行人供应醒神茶。', { 商贸: 3, 给养: 1 }],
    ],
    玉石工艺: [
      ['store', '灵玉库', 3, '隔开碎玉和完玉，防止磕裂。', { 营造: 2, 商贸: 1 }],
      ['mill', '灵砂碾', 2, '把碎玉细磨成砂。', { 营造: 3 }],
      ['yard', '制符院', 3, '裁纸研墨，绘制照明符。', { 营造: 2, 商贸: 2 }],
      ['forge', '铸剑庐', 0, '锻打轻盈坚韧的剑胚。', { 营造: 4 }],
      ['bath', '洗剑池', 3, '以流泉冷却刚锻好的剑身。', { 营造: 2, 宜居: 1 }],
      ['pavilion', '听风亭', 2, '从檐角风铎辨别山风走向。', { 宜居: 2, 营造: 1 }],
    ],
    星海舟行: [
      ['observatory', '浑天台', 1, '跟踪云上星辰的方位。', { 营造: 2, 宜居: 1 }],
      ['shrine', '星君祠', 3, '为远航者举行祈星礼。', { 宜居: 3 }],
      ['wind', '驭风轮', 0, '将不定山风转成平稳轴力。', { 营造: 4 }],
      ['beacon', '引星灯', 3, '夜间向过路飞舟标示山崖。', { 商贸: 3, 宜居: 1 }],
      ['dock', '飞舟台', 2, '为跨山飞舟留出卸货位。', { 商贸: 4 }],
      ['tent', '云游帐', 1, '各派访客在此交换见闻。', { 商贸: 2, 宜居: 2 }],
    ],
  },
  [
    ['开山授课', 'gate hall', '访客从山门直接入殿听讲。', { 宜居: 2, 商贸: 1 }],
    ['经卷传抄', 'archive hall', '讲解时对读旧卷，减少工诀错漏。', { 营造: 4 }],
    ['晨钟暮课', 'house tower', '远近弟子闻铃一同早起。', { 宜居: 3 }],
    ['临池试剑', 'bath arena', '新剑出池就能在坪上校正平衡。', { 营造: 3 }],
    ['余水润圃', 'bath farm', '洗剑池澄清的溢水流入药畦。', { 给养: 3 }],
    ['玉露育苗', 'well farm', '拂晓就用新露催芽。', { 给养: 4 }],
    ['鹤鹿同春', 'garden stable', '林下有鹿，枝头有鹤，游人慕名而来。', { 宜居: 2, 商贸: 2 }],
    ['药渣肥田', 'kiln farm', '炼后草渣回填药畦。', { 给养: 3 }],
    ['云客品茗', 'shop tent', '访客歇宿时顺道买茶。', { 商贸: 3 }],
    ['碎玉归砂', 'store mill', '库中残片直接送碾，少损好玉。', { 营造: 3 }],
    ['灯符引航', 'yard beacon', '符纸轮换供光，星灯不怕云遮。', { 商贸: 3 }],
    ['风轮鼓火', 'wind forge', '风轮带动风箱，炉火更旺，锤声也更响。', { 营造: 5, 宜居: -1 }],
    ['听风辨向', 'pavilion wind', '按风铎声调节轮叶角度。', { 营造: 3 }],
    ['风送飞舟', 'wind dock', '轮轴绞紧发舟索，减少候风时间。', { 商贸: 4 }],
    ['星祭定期', 'observatory shrine', '以星轨定下集会良辰。', { 宜居: 3 }],
    ['云游问道', 'gate tent', '山门旁设访客营地，免走回头路。', { 商贸: 2, 宜居: 1 }],
    ['鹿角入丹', 'stable kiln shop', '落角制丸，随药茶送往山下。', { 给养: 3, 商贸: 2 }],
    [
      '星图导航',
      'observatory beacon dock',
      '浑天台校准灯向，飞舟能穿过厚云回港。',
      { 商贸: 4, 宜居: 2 },
    ],
    ['玉砂成符', 'store mill yard', '碎玉磨砂调墨，制符院有了稳定原料。', { 营造: 3, 商贸: 3 }],
    ['御风淬剑', 'forge bath wind', '炉火借风，剑身入泉，频繁淬火多耗泉水。', { 营造: 6, 给养: -1 }],
    ['听铃演武', 'tower hall arena', '铃声为号，殿前所学当场拆招。', { 营造: 3, 宜居: 2 }],
  ],
  [
    ['shrine', 2, 1],
    ['observatory', 3, 1],
    ['beacon', 4, 2],
    ['dock', 5, 3],
    ['wind', 5, 4],
    ['tower', 2, 3],
    ['hall', 3, 3],
    ['arena', 3, 4],
    ['gate', 3, 5],
    ['tent', 2, 5],
    ['well', 0, 3],
    ['farm', 1, 2],
    ['kiln', 1, 1],
  ],
)

export const towns = [river, dune, snow, sky]
