/*
 * The demo's example workbooks. Every name and number is invented.
 *
 *   node app/examples/make-examples.cjs        → app/examples/tidy.xlsx, unusual.xlsx, not-an-estimate.xlsx
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'vendor', 'xlsx.full.min.js'), 'utf8'));
/* global XLSX */

const ITEMS = [
  ['Песок строительный', 'м3', 12.5, 85000], ['Щебень фракции 20-40 мм', 'м3', 30, 120000], ['Цемент М400', 'т', 4.2, 1150000],
  ['Арматура А500С диаметр 12 мм', 'т', 1.75, 9800000], ['Кирпич керамический полнотелый', 'шт', 6400, 1450],
  ['Бетон В15 товарный', 'м3', 18, 780000], ['Доска обрезная 50 мм', 'м3', 2.6, 2900000], ['Гвозди строительные', 'кг', 35, 21000],
  ['Битум дорожный БНД 60/90', 'т', 2.4, 6500000], ['Плёнка гидроизоляционная', 'м2', 240, 9500],
  ['Кран автомобильный 25 т', 'маш.-ч', 16, 450000], ['Экскаватор 0,65 м3', 'маш.-ч', 12, 520000], ['Автосамосвал 10 т', 'маш.-ч', 22, 310000],
  ['Рабочий строитель разряд 3,8', 'чел.-ч', 220, 28000], ['Машинист крана', 'чел.-ч', 16, 34000], ['Электросварщик', 'чел.-ч', 40, 36000]
];
const round2 = (x) => Math.round(x * 100) / 100;

function save(name, sheets) {
  const wb = XLSX.utils.book_new();
  sheets.forEach(([title, aoa, widths]) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (widths) ws['!cols'] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, title);
  });
  const out = path.join(__dirname, name);
  fs.writeFileSync(out, Buffer.from(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  console.log('wrote', path.relative(process.cwd(), out));
}

/* 1. tidy: the header words every program knows, a numbering row, sections, a total */
{
  const aoa = [['ЛОКАЛЬНАЯ СМЕТА № 3 (ПРИМЕР)'], ['Объект: склад учебный'], [],
    ['№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Сумма'], [1, 2, 3, 4, 5, 6, 7]];
  let k = 1, total = 0;
  [['Раздел 1. Материалы', ITEMS.slice(0, 10)], ['Раздел 2. Машины и механизмы', ITEMS.slice(10, 13)], ['Раздел 3. Труд', ITEMS.slice(13)]]
    .forEach(([sec, list]) => {
      aoa.push([null, null, sec]);
      list.forEach((it) => { const s = round2(it[2] * it[3]); total += s; aoa.push([k, 'С' + (100 + k) + '-1', it[0], it[1], it[2], it[3], s]); k++; });
    });
  aoa.push([null, null, 'ИТОГО по смете', null, null, null, round2(total)]);
  save('tidy.xlsx', [['Смета', aoa, [5, 10, 40, 9, 9, 12, 14]]]);
}

/* 2. unusual: header words nobody's rules know, the price before the quantity, extra columns, and a summary sheet */
{
  const aoa = [['ВЕДОМОСТЬ РЕСУРСОВ (ПРИМЕР)'], ['составлена для демонстрации'], [],
    ['Поз.', 'Обоснование', 'Работы и затраты', 'Изм.', 'Стоим. ед.', 'Объём', 'Всего', 'Примечание']];
  ITEMS.forEach((it, i) => aoa.push([i + 1, 'Р-' + (40 + i), it[0] + ' для общестроительных работ', it[1], it[3], it[2], round2(it[2] * it[3]),
    i % 5 === 0 ? 'по прайсу' : null]));
  const sum = [['СВОД (ПРИМЕР)'], [], ['Раздел', 'Сумма'], ['Материалы', 1], ['Машины', 2], ['Труд', 3]];
  save('unusual.xlsx', [['Ведомость', aoa, [5, 10, 52, 8, 12, 9, 14, 12]], ['Свод', sum, [20, 14]]]);
}

/* 3. not an estimate: numbers, but nothing where quantity × price = sum */
{
  const aoa = [['ТАБЕЛЬ УЧЁТА РАБОЧЕГО ВРЕМЕНИ (ПРИМЕР)'], [], ['№', 'Сотрудник', 'Участок', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Итого часов']];
  ['Иванов А.', 'Петров Б.', 'Сидоров В.', 'Кузнецов Г.', 'Смирнов Д.', 'Попов Е.', 'Васильев Ж.'].forEach((n, i) => {
    const h = [8, 8, 7 + (i % 2), 8, 6 + (i % 3)];
    aoa.push([i + 1, n, 'Участок ' + (1 + (i % 3)), ...h, h.reduce((a, b) => a + b, 0)]);
  });
  save('not-an-estimate.xlsx', [['Табель', aoa, [5, 16, 12, 5, 5, 5, 5, 5, 12]]]);
}
