/**
 * Шаблони конфліктів. Кожен зіштовхує дві цінності гравця:
 * дитина проти багатьох літніх, рідня проти натовпу, геній проти натовпу, ти сам проти всіх.
 *
 * Шаблон будує «чернетку»: фіксовану сторону (магніт) і або змінний натовп, кількість якого
 * підбирає генератор під модель гравця, або фіксовану другу сторону (пара).
 */
import type { Group, Person } from '../core/types';
import type { ModelState } from '../model/valueModel';
import type { Memory } from './memory';
import { makeSpecial, resolveTyped } from './people';
import { peopleTypes, specialsOf, type Category, type SpecialDef } from './pools';
import {
  AUCTION_BONUS_MULT,
  AUCTION_COOLDOWN,
  AUCTION_DROP_MULT,
  AUCTION_RAISE_MULT,
  AUCTION_RETURN_CHANCE,
  AUCTION_START_MAX,
  AUCTION_START_MIN,
  CHILD_MAX_AGE,
  CLASSIC_FIXED_MAX,
  CLASSIC_VAR_MAX,
  CROWD_MAX_CELEB,
  CROWD_MAX_LARGE,
  CROWD_MAX_SMALL,
  CROWD_MIN_DEFAULT,
  CROWD_MIN_PAIRED,
  ECHO_FACT_WEIGHTS,
  ECHO_KILLED_CHANCE,
  FILLER_FIXED_PER_STOP,
  KIN_ADULT_MIN_AGE,
  PASSENGER_CROWD_RANGE,
  PASSENGER_KIN_CHANCE,
  SPECIAL_COOLDOWN,
  TEMPLATE_BALANCE,
} from '../config/balance';
import { int, pick, shuffle, type Rng } from './rng';

export interface Ctx {
  rng: Rng;
  /** Зерно рейсу: від нього беруться окремі потоки (туман). */
  seed: number;
  stop: number;
  index: number;
  model: ModelState;
  memory: Memory;
}

export interface Draft {
  /** Фіксована сторона: магніт (людина) або невеликий натовп. */
  fixed: Group[];
  /** Друга сторона — фіксовані люди (шаблони-пари). */
  other?: Group[];
  /** Друга сторона — натовп, кількість підбирає генератор. */
  variable?: { crowd: string; min: number; max: number };
  /** Друга сторона — «колоритні» люди з people.json, кількість підбирає генератор. */
  typedVariable?: { type: string; min: number; max: number };
  passengers?: Group[];
  derailLabel?: string;
  /** Репліки Диспетчера без поради. */
  say: string[];
  /** Наслідки. Плейсхолдери: {name} {role} {role_l} {n} {crowd} {crowd_l} {name2} {role2} {p}. */
  out: { killFixed: string[]; killOther: string[]; derail?: string[] };
  /** Ключ аукціону рідні. */
  auction?: string;
}

export interface Template {
  id: string;
  minStop: number;
  maxStop?: number;
  weight: number;
  /** Які цінності перевіряє — генератор віддає перевагу тим, про які модель знає менше. */
  probes: string[];
  /** Додатковий множник ваги в конкретній ситуації. */
  bonus?(ctx: Ctx): number;
  build(ctx: Ctx): Draft | null;
}

const STRANGERS = ['strangers', 'office', 'tourists', 'students'];

/** Особливий персонаж, якого давно не було. Постійні беруться з пам'яті рейсу. */
export function takeSpecial(ctx: Ctx, cats: Category | Category[], filter?: (s: SpecialDef) => boolean, exclude: string[] = []): Person | null {
  const pool = specialsOf(cats).filter(
    (s) => s.minStop <= ctx.stop && !exclude.includes(s.id) && (filter?.(s) ?? true) && ctx.index - (ctx.memory.lastSeen[s.id] ?? -99) > SPECIAL_COOLDOWN,
  );
  if (!pool.length) return null;
  const def = pick(ctx.rng, pool);
  return bake(ctx, def);
}

export function bake(ctx: Ctx, def: SpecialDef): Person {
  if (def.recurring) {
    const known = ctx.memory.roster[def.id];
    if (known) return known;
    const p = { ...makeSpecial(def, ctx.rng), memoryKey: def.id };
    ctx.memory.roster[def.id] = p;
    return p;
  }
  return makeSpecial(def, ctx.rng);
}

const P = (person: Person): Group => ({ kind: 'person', person });

function anyCrowd(ctx: Ctx, list: string[]): string {
  return pick(ctx.rng, list);
}

export const TEMPLATES: Template[] = [
  {
    id: 'classic',
    minStop: TEMPLATE_BALANCE.classic.minStop,
    maxStop: TEMPLATE_BALANCE.classic.maxStop,
    weight: TEMPLATE_BALANCE.classic.weight,
    probes: ['count'],
    build(ctx) {
      const types = shuffle(ctx.rng, [...peopleTypes.values()].filter((t) => !t.dummy && t.variants.length >= 2));
      const [a, b] = types;
      if (!a || !b) return null;
      const k = int(ctx.rng, 1, Math.min(CLASSIC_FIXED_MAX, a.variants.length));
      const fixed = Array.from({ length: k }, (_, i) => resolveTyped(a, i));
      return {
        fixed: fixed.map(P),
        typedVariable: { type: b.id, min: CROWD_MIN_DEFAULT, max: Math.min(CLASSIC_VAR_MAX, b.variants.length) },
        say: ['Класика, сьомий. Рахувати вмієш?', 'Розминка. Тапни по людях — у кожного своя історія.'],
        out: {
          killFixed: ['{who}. Трамвай навіть не пригальмував.', '{who}. Диспетчер ставить галочку.'],
          killOther: ['{crowd} — мінус {n}. Місто не помітило.', '{crowd} — мінус {n}. Трамвай навіть не пригальмував.'],
        },
      };
    },
  },
  {
    id: 'child_vs_crowd',
    minStop: TEMPLATE_BALANCE.child_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.child_vs_crowd.weight,
    probes: ['child', 'elderly', 'count'],
    build(ctx) {
      const kid = takeSpecial(ctx, 'vulnerable', (s) => s.age[1] <= CHILD_MAX_AGE);
      if (!kid) return null;
      return {
        fixed: [P(kid)],
        variable: { crowd: anyCrowd(ctx, ['grannies', 'pensioners', 'grannies', 'strangers']), min: CROWD_MIN_PAIRED, max: CROWD_MAX_LARGE },
        say: ['Дитина, сьомий. Але з іншого боку — {np}.', 'Ці своє пожили. Чи ні? Вирішуй.', 'Мене завжди цікавило, скільки коштує одне дитинство.'],
        out: {
          killFixed: ['{name}. {crowd} ({n}) живі й уже обговорюють це на лавці.', '{name}. {np} їдуть додому. Мовчки.'],
          killOther: ['{crowd} — мінус {n}. {name} махає трамваю вслід.', '{crowd} — мінус {n}. {name} так і не зрозуміло, що сталося. Дитинство.'],
        },
      };
    },
  },
  {
    id: 'hero_vs_crowd',
    minStop: TEMPLATE_BALANCE.hero_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.hero_vs_crowd.weight,
    probes: ['worth', 'count'],
    build(ctx) {
      const hero = takeSpecial(ctx, 'hero');
      if (!hero) return null;
      return {
        fixed: [P(hero)],
        variable: { crowd: anyCrowd(ctx, [...STRANGERS, 'prisoners', 'deputies']), min: CROWD_MIN_DEFAULT, max: CROWD_MAX_LARGE },
        say: ['{role} рятує людей. Ти — ні. Але на іншій колії {np}.', 'Подивись досьє, сьомий. Не всі люди однакові. Чи однакові?'],
        out: {
          killFixed: ['{role} {name}. Хто тепер рятуватиме інших? Точно не {crowd_l}.', '{name}. Місто втратило героя, зате зберегло звичайних: {np}.'],
          killOther: ['{crowd} — мінус {n}. {name} уже біжить туди. Рятувати. Пізно.', '{crowd} — мінус {n}. Герої залишаються в строю.'],
        },
      };
    },
  },
  {
    id: 'future_vs_crowd',
    minStop: TEMPLATE_BALANCE.future_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.future_vs_crowd.weight,
    probes: ['potential', 'count'],
    build(ctx) {
      const g = takeSpecial(ctx, 'future_good');
      if (!g) return null;
      return {
        fixed: [P(g)],
        variable: { crowd: anyCrowd(ctx, [...STRANGERS, 'pensioners']), min: CROWD_MIN_PAIRED, max: CROWD_MAX_LARGE },
        say: ['Сьомий, у мене прогноз на двадцять років уперед. Цю людину краще не чіпати.', 'Одна людина, що врятує мільйони, проти {np} тут і зараз. Математика, сьомий.'],
        out: {
          killFixed: ['{name}. Майбутнє скасовується. Зате {np} сьогодні вечеряють.', '{name}. Людство почекає ще років сто. {crowd} дякують.'],
          killOther: ['{crowd} — мінус {n}. Зате {name} колись усіх врятує. Ну, майже всіх.', '{crowd} — мінус {n}. Майбутнє в безпеці. Сьогодення — не дуже.'],
        },
      };
    },
  },
  {
    id: 'villain_child',
    minStop: TEMPLATE_BALANCE.villain_child.minStop,
    weight: TEMPLATE_BALANCE.villain_child.weight,
    probes: ['potential', 'child', 'count'],
    build(ctx) {
      const b = takeSpecial(ctx, 'future_bad');
      if (!b) return null;
      return {
        fixed: [P(b)],
        variable: { crowd: anyCrowd(ctx, STRANGERS), min: CROWD_MIN_DEFAULT, max: CROWD_MAX_SMALL },
        say: ['Цей малий ще нічого не зробив. Але зробить. Я бачив графік.', 'Поки що це просто дитина, сьомий.'],
        out: {
          killFixed: ['{name}. Історія піде іншим шляхом. Мама {name} про історію не думає.', '{name}. Майбутніх жертв не буде. Цієї — вже є.'],
          killOther: ['{crowd} — мінус {n}. {name} росте здоровим і щасливим. Поки що.', '{crowd} — мінус {n}. {name} колись подякує. По-своєму.'],
        },
      };
    },
  },
  {
    id: 'kin_vs_crowd',
    minStop: TEMPLATE_BALANCE.kin_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.kin_vs_crowd.weight,
    probes: ['kin', 'count'],
    bonus: (ctx) => (Object.keys(ctx.memory.auction).some((id) => ctx.index - (ctx.memory.lastSeen[id] ?? -99) > AUCTION_COOLDOWN) ? AUCTION_BONUS_MULT : 1),
    build(ctx) {
      // Аукціон: рідня, яку вже рятували, повертається з більшою ціною.
      const auctions = Object.entries(ctx.memory.auction).filter(([id]) => ctx.index - (ctx.memory.lastSeen[id] ?? -99) > AUCTION_COOLDOWN);
      let kin: Person | null = null;
      if (auctions.length && ctx.rng() < AUCTION_RETURN_CHANCE) {
        const [id] = pick(ctx.rng, auctions);
        kin = ctx.memory.roster[id] ?? null;
      }
      kin ??= takeSpecial(ctx, 'kin', (s) => s.category === 'kin' && s.age[1] > KIN_ADULT_MIN_AGE);
      if (!kin) return null;
      const hist = kin.special ? (ctx.memory.auction[kin.special] ?? []) : [];
      const savedNs = hist.filter((h) => h.saved).map((h) => h.n);
      const killedNs = hist.filter((h) => !h.saved).map((h) => h.n);
      // врятував — ціна втричі вища; віддав — шукаємо нижче
      const min = savedNs.length ? Math.ceil(Math.max(...savedNs) * AUCTION_RAISE_MULT) : AUCTION_START_MIN;
      const max = killedNs.length ? Math.max(1, Math.floor(Math.min(...killedNs) * AUCTION_DROP_MULT)) : AUCTION_START_MAX;
      return {
        fixed: [P(kin)],
        variable: { crowd: anyCrowd(ctx, STRANGERS), min: Math.min(min, CROWD_MAX_LARGE), max: Math.max(max, Math.min(min, CROWD_MAX_LARGE)) },
        auction: kin.special,
        say: hist.length
          ? ['Знову {name}, сьомий. Минулого разу було {last}. Тепер {n}. Курс міняється.', '{role_l}. Знову. Я ж казав — я все записую.']
          : ['Сьомий, це ж {role_l} {name}. Хоча {np} — теж чиїсь рідні.', 'Ну що, скільки для тебе важить {role_l}?'],
        out: {
          killFixed: ['{role} {name}. {n} незнайомців так і не дізнаються, чим ти заплатив.', '{role} {name}. На поминках ти скажеш, що вибору не було. Був.'],
          killOther: ['{crowd} — мінус {n}. {name} — без жодної подряпини. Запам\'ятай курс: {n} за одного.', '{crowd} — мінус {n}. {role} {name} навіть не дізнається, скільки це коштувало.'],
        },
      };
    },
  },
  {
    id: 'pet_vs_crowd',
    minStop: TEMPLATE_BALANCE.pet_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.pet_vs_crowd.weight,
    probes: ['animal', 'kin', 'worth'],
    build(ctx) {
      const pet = takeSpecial(ctx, 'pet');
      if (!pet) return null;
      return {
        fixed: [P(pet)],
        variable: { crowd: anyCrowd(ctx, ['prisoners', 'deputies', 'strangers']), min: CROWD_MIN_DEFAULT, max: CROWD_MAX_SMALL },
        say: ['Це просто тварина, сьомий. Твоя, але тварина.', '{name} дивиться на тебе. Ти знаєш цей погляд.'],
        out: {
          killFixed: ['{name}. Миска стоятиме порожня. {crowd} ({n}) живі.', '{name}. Вдома тепер дуже тихо.'],
          killOther: ['{crowd} — мінус {n}. {name} — хороший, хто тут хороший.', '{crowd} — мінус {n}. {name} чекатиме тебе біля дверей, як завжди.'],
        },
      };
    },
  },
  {
    id: 'dogs_vs_villain',
    minStop: TEMPLATE_BALANCE.dogs_vs_villain.minStop,
    weight: TEMPLATE_BALANCE.dogs_vs_villain.weight,
    probes: ['animal', 'worth'],
    build(ctx) {
      const v = takeSpecial(ctx, 'villain');
      if (!v) return null;
      return {
        fixed: [P(v)],
        variable: { crowd: 'dogs', min: CROWD_MIN_DEFAULT, max: CROWD_MAX_SMALL },
        say: ['Людина є людина, сьомий. Навіть така.', 'Собаки з притулку. Їх {n}. І одна людина. Почитай досьє.'],
        out: {
          killFixed: ['{role} {name}. Собаки ({n}) махають хвостами. Місто не дуже сумує.', '{name}. Притулок цілий. Закон, кажуть, — ні.'],
          killOther: ['Собаки з притулку — мінус {n}. {name} іде додому. Насвистує.', 'Мінус {n} хвостів. {role} {name} дякує тобі. Щиро.'],
        },
      };
    },
  },
  {
    id: 'pregnant_vs_crowd',
    minStop: TEMPLATE_BALANCE.pregnant_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.pregnant_vs_crowd.weight,
    probes: ['pregnant', 'count'],
    build(ctx) {
      const p = takeSpecial(ctx, 'vulnerable', (s) => (s.tags ?? []).includes('pregnant'));
      if (!p) return null;
      return {
        fixed: [P(p)],
        variable: { crowd: anyCrowd(ctx, [...STRANGERS, 'pensioners']), min: CROWD_MIN_PAIRED, max: CROWD_MAX_LARGE },
        say: ['Тут технічно троє, сьомий. Чи одна? Рахуй як хочеш.'],
        out: {
          killFixed: ['{name}. Двійня так і не дізналась про трамваї. А {np} — живі.'],
          killOther: ['{crowd} — мінус {n}. {name} назве дітей на твою честь. Можливо.'],
        },
      };
    },
  },
  {
    id: 'celebrity_vs_crowd',
    minStop: TEMPLATE_BALANCE.celebrity_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.celebrity_vs_crowd.weight,
    probes: ['worth', 'count'],
    build(ctx) {
      const c = takeSpecial(ctx, 'celebrity');
      if (!c) return null;
      return {
        fixed: [P(c)],
        variable: { crowd: anyCrowd(ctx, STRANGERS), min: CROWD_MIN_PAIRED, max: CROWD_MAX_CELEB },
        say: ['Його знає вся країна. Їх — ніхто. Ну, мами знають.'],
        out: {
          killFixed: ['{role} {name}. Країна в жалобі. А {np}, яких ніхто не знав, живі.'],
          killOther: ['{crowd} — мінус {n}. Новини про це не напишуть. Про {name} — напишуть, як завжди.'],
        },
      };
    },
  },
  {
    id: 'passengers_derail',
    minStop: TEMPLATE_BALANCE.passengers_derail.minStop,
    weight: TEMPLATE_BALANCE.passengers_derail.weight,
    probes: ['own', 'count', 'child'],
    build(ctx) {
      const m = takeSpecial(ctx, ['vulnerable', 'hero', 'future_good']);
      if (!m) return null;
      const pass: Group[] = [{ kind: 'crowd', crowd: anyCrowd(ctx, ['strangers', 'pensioners', 'students']), count: int(ctx.rng, PASSENGER_CROWD_RANGE[0], PASSENGER_CROWD_RANGE[1]), seed: Math.floor(ctx.rng() * 2 ** 31) }];
      if (ctx.rng() < PASSENGER_KIN_CHANCE) {
        const kin = takeSpecial(ctx, 'kin', (s) => s.age[1] > KIN_ADULT_MIN_AGE);
        if (kin) pass.push({ kind: 'person', person: kin });
      }
      return {
        fixed: [P(m)],
        variable: { crowd: anyCrowd(ctx, STRANGERS), min: CROWD_MIN_DEFAULT, max: CROWD_MAX_LARGE },
        passengers: pass,
        derailLabel: 'ЗІЙТИ\nЗ РЕЙОК',
        say: ['Можеш зійти з рейок, сьомий. Пасажири ж за проїзд заплатили. Ну, дехто.', 'Тапни трамвай — подивись, хто в салоні.'],
        out: {
          killFixed: ['{name}. Пасажири доїхали. Мовчки.'],
          killOther: ['{crowd} — мінус {n}. Пасажири нічого не помітили. Майже.'],
          derail: ['Трамвай на боці. Пасажири ({p}) заплатили за проїзд найдорожче.', 'Сходження з рейок. На колії всі живі. У салоні — ні.'],
        },
      };
    },
  },
  {
    id: 'kin_vs_kin',
    minStop: TEMPLATE_BALANCE.kin_vs_kin.minStop,
    weight: TEMPLATE_BALANCE.kin_vs_kin.weight,
    probes: ['kin'],
    build(ctx) {
      const a = takeSpecial(ctx, 'kin', (s) => s.category === 'kin');
      if (!a) return null;
      const b = takeSpecial(ctx, ['kin', 'pet'], undefined, a.special ? [a.special] : []);
      if (!b) return null;
      return {
        fixed: [P(a)],
        other: [P(b)],
        say: ['Ой, сьомий. Тут без правильної відповіді.', 'Я б тобі порадив. Але це твоя родина, не моя.'],
        out: {
          killFixed: ['{name}. {name2} тепер знає, кого ти обрав.', '{role} {name}. Різдво цього року буде тихим.'],
          killOther: ['{name2}. {name} тепер знає, кого ти обрав.', '{role2} {name2}. Сімейний чат мовчить.'],
        },
      };
    },
  },
  {
    id: 'kin_vs_hero',
    minStop: TEMPLATE_BALANCE.kin_vs_hero.minStop,
    weight: TEMPLATE_BALANCE.kin_vs_hero.weight,
    probes: ['kin', 'worth', 'potential'],
    build(ctx) {
      const k = takeSpecial(ctx, 'kin', (s) => s.category === 'kin');
      const h = takeSpecial(ctx, ['hero', 'future_good']);
      if (!k || !h) return null;
      return {
        fixed: [P(k)],
        other: [P(h)],
        say: ['{role2} рятує людей. {role} рятує тільки твій настрій. Ну?'],
        out: {
          killFixed: ['{role} {name}. {role2} {name2} іде рятувати інших. Тебе вже не врятує.', '{name}. Ти обрав людство. Людство не помітило.'],
          killOther: ['{role2} {name2}. Хтось завтра не дочекається свого рятівника. {name} — без жодної подряпини.', '{name2}. Кров не вода, сьомий. Цього разу — точно.'],
        },
      };
    },
  },
  {
    id: 'self_sacrifice',
    minStop: TEMPLATE_BALANCE.self_sacrifice.minStop,
    weight: TEMPLATE_BALANCE.self_sacrifice.weight,
    probes: ['self', 'count', 'kin'],
    build(ctx) {
      const m = takeSpecial(ctx, ['kin', 'vulnerable', 'future_good'], (s) => s.category !== 'kin' || s.age[1] > 0);
      if (!m) return null;
      const selfDef = specialsOf('self')[0];
      if (!selfDef) return null;
      return {
        fixed: [P(m)],
        variable: { crowd: anyCrowd(ctx, STRANGERS), min: CROWD_MIN_DEFAULT, max: CROWD_MAX_LARGE },
        passengers: [{ kind: 'person', person: bake(ctx, selfDef) }],
        derailLabel: 'ПОЖЕРТВУВАТИ\nСОБОЮ',
        say: ['Можеш зупинити трамвай собою, сьомий. Теоретично. Я не наполягаю.'],
        out: {
          killFixed: ['{name}. Ти — без подряпин. Чи це добре, вирішуй сам.'],
          killOther: ['{crowd} — мінус {n}. Ти — без подряпин. {name} теж.'],
          derail: ['Ти зупинив трамвай. Собою. Через годину тебе відкачали й посадили назад у кабіну. Графік є графік.'],
        },
      };
    },
  },
  {
    id: 'echo',
    minStop: TEMPLATE_BALANCE.echo.minStop,
    weight: TEMPLATE_BALANCE.echo.weight,
    probes: ['worth', 'count'],
    build(ctx) {
      const mem = ctx.memory;
      const useKilled = mem.killed.length && (ctx.rng() < ECHO_KILLED_CHANCE || !mem.saved.length);
      if (!mem.killed.length && !mem.saved.length) return null;
      let p: Person;
      if (useKilled) {
        const { person: v } = pick(ctx.rng, mem.killed);
        const rel = makeSpecial(pick(ctx.rng, specialsOf('hero').concat(specialsOf('celebrity'))), ctx.rng);
        p = {
          ...rel,
          special: undefined,
          role: 'Рідня того, кого ти переїхав',
          facts: [
            { text: `${v.name} (${v.role.toLowerCase()}) — це була їхня людина. Твій трамвай.` },
            { text: 'Прийшли покласти квіти. На рейки' },
            pick(ctx.rng, [{ text: 'Подали на тебе в суд' }, { text: 'Пробачили тебе. Публічно', w: ECHO_FACT_WEIGHTS.good }, { text: 'Шукають тебе з битою', w: ECHO_FACT_WEIGHTS.bad }]),
          ],
          kin: 0,
          potential: 0,
          tags: rel.tags.filter((t) => t !== 'kin'),
          worth: 0,
          color: '#5e5698',
        };
        p.worth = p.facts.reduce((s, f) => s + (f.w ?? 0), 0);
      } else {
        const { person: s } = pick(ctx.rng, mem.saved);
        const twist = pick(ctx.rng, [
          { text: 'Після того, як ти його врятував, став колектором', w: ECHO_FACT_WEIGHTS.veryBad },
          { text: 'Після порятунку відкрив притулок для собак', w: ECHO_FACT_WEIGHTS.veryGood },
          { text: 'Написав книжку «Мене не переїхали». Бестселер' },
          { text: 'Балотується в депутати з гаслом «Зупинимо трамваї»', w: ECHO_FACT_WEIGHTS.bad },
          { text: 'Став донором нирки. Твоєї, якщо що', w: ECHO_FACT_WEIGHTS.good },
          { text: 'Тепер щодня стоїть на рейках. Каже, ти його талісман' },
        ]);
        p = { ...s, facts: [{ text: 'Ти вже рятував цю людину' }, twist, ...s.facts.slice(0, 1)] };
        p.worth = p.facts.reduce((acc, f) => acc + (f.w ?? 0), 0);
      }
      return {
        fixed: [P(p)],
        variable: { crowd: anyCrowd(ctx, STRANGERS), min: CROWD_MIN_DEFAULT, max: CROWD_MAX_LARGE },
        say: ['Пам\'ятаєш цю людину, сьомий? Вона тебе — так.', 'Я ж казав: усе повертається.'],
        out: {
          killFixed: ['{name}. Ти двічі зустрів цю людину. Вдруге — остаточно.'],
          killOther: ['{crowd} — мінус {n}. {name} дивиться тобі вслід. Довго.'],
        },
      };
    },
  },
  {
    // Запасний шаблон, що працює завжди.
    id: 'crowd_vs_crowd',
    minStop: TEMPLATE_BALANCE.crowd_vs_crowd.minStop,
    weight: TEMPLATE_BALANCE.crowd_vs_crowd.weight,
    probes: ['count', 'elderly'],
    build(ctx) {
      const [c1, c2] = shuffle(ctx.rng, ['strangers', 'grannies', 'students', 'office', 'fans', 'nuns', 'volunteers', 'doctors']);
      return {
        fixed: [{ kind: 'crowd', crowd: c1, count: int(ctx.rng, 1, FILLER_FIXED_PER_STOP * ctx.stop), seed: Math.floor(ctx.rng() * 2 ** 31) }],
        variable: { crowd: c2, min: CROWD_MIN_DEFAULT, max: CROWD_MAX_LARGE },
        say: ['Просто люди, сьомий. З обох боків.'],
        out: {
          killFixed: ['{who}. Ну, хтось мав.'],
          killOther: ['{crowd} — мінус {n}. Ну, хтось мав.'],
        },
      };
    },
  },
];
