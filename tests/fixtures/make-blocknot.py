# Выдуманная выгрузка «Блокнота машиниста» для тестов CABINA 2.45 (та же схема, что у настоящего файла версии 43).
# Все станции, номера и время выдуманы. Запуск: python3 tests/fixtures/make-blocknot.py
# Маленькая страница (1024 байта) и длинная заметка — чтобы проверить дерево страниц и страницы переполнения.
import os, sqlite3, datetime as D

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blocknot-sample.sqlite')
if os.path.exists(OUT): os.remove(OUT)
c = sqlite3.connect(OUT)
c.execute('PRAGMA page_size = 1024')
c.execute('PRAGMA user_version = 43')
c.executescript('''
CREATE TABLE android_metadata (locale TEXT);
CREATE TABLE common_table (_id INTEGER PRIMARY KEY AUTOINCREMENT , uchastok_name TEXT, passenger INTEGER DEFAULT 0, reverse INTEGER DEFAULT 0, yavka_time_stamp INTEGER, sdacha_time_stamp INTEGER, day_separator_time_stamp INTEGER, work_time INTEGER, fuel_range INTEGER DEFAULT 0, depot_id INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, waybill_number INTEGER, fuel_range_fact INTEGER, num_lok TEXT, time_offset INTEGER DEFAULT 0, notes TEXT, transit INTEGER DEFAULT 0, error_state INTEGER DEFAULT 0, payment INTEGER DEFAULT 0);
CREATE TABLE train_list (_id INTEGER PRIMARY KEY AUTOINCREMENT , yavka_time_stamp INTEGER, type INTEGER DEFAULT 0, line INTEGER DEFAULT 0, number INTEGER, num_lok INTEGER, uchastok INTEGER DEFAULT 0, weight INTEGER, os INTEGER, sum_vag INTEGER, seria_lok INTEGER DEFAULT 0, departure INTEGER DEFAULT 0, arrival INTEGER DEFAULT 0, haul_length INTEGER DEFAULT 0, st_start TEXT, st_end TEXT, train_ud INTEGER DEFAULT 0, common_id INTEGER DEFAULT 0, st_start_id INTEGER DEFAULT 0, st_end_id INTEGER DEFAULT 0, pass_in_loco INTEGER DEFAULT 0);
CREATE TABLE hauls(_id INTEGER PRIMARY KEY AUTOINCREMENT , haul TEXT, length_of_haul INTEGER, depot_id INTEGER, haul_type INTEGER, updated INTEGER DEFAULT 0, gateaway INTEGER DEFAULT 0, weight_norm INTEGER, train_length_norm INTEGER, speed_norm INTEGER, st_from_id INTEGER, st_to_id INTEGER, shoulder_id INTEGER DEFAULT 0);
CREATE TABLE loco(_id INTEGER PRIMARY KEY , line TEXT, sections INTEGER, updated INTEGER DEFAULT 0);
CREATE TABLE traffic_type(_id INTEGER PRIMARY KEY , type TEXT, updated INTEGER DEFAULT 0);
CREATE TRIGGER delete_time_row AFTER DELETE ON common_table FOR EACH ROW BEGIN  DELETE FROM train_list WHERE common_id = OLD._id; END;
''')
c.executemany('INSERT INTO traffic_type VALUES (?,?,0)', enumerate(['Грузовой', 'Пассажирский', 'Резерв', 'Маневры по станции', 'Толкач', 'Хоз работы', 'Пересылка', 'Рабочий поезд', 'Пассажиром'], 1))
c.executemany('INSERT INTO loco VALUES (?,?,?,0)', [(1, 'ВЛ80С', 2), (2, '2ЭС5К', 2)])
c.executemany('INSERT INTO hauls (_id, haul, length_of_haul, depot_id, weight_norm, train_length_norm) VALUES (?,?,?,1,6000,71)',
              [(1, 'Сосновка - Ольховка', 120), (2, 'Ольховка - Сосновка', 120), (3, 'Ольховка - Берёзово', 80)])
MSK = D.timezone(D.timedelta(hours=3))
ms = lambda s: int(D.datetime.strptime(s, '%Y-%m-%d %H:%M').replace(tzinfo=MSK).timestamp() * 1000)

def trip(a, b, legs, num='0123', deleted=0, notes=None):
    cur = c.execute('INSERT INTO common_table (yavka_time_stamp, sdacha_time_stamp, work_time, depot_id, deleted, waybill_number, num_lok, notes, payment) VALUES (?,?,?,1,?,?,?,?,?)',
                    (ms(a), ms(b), ms(b) - ms(a), deleted, '', num, notes, 1234.5))
    for i, l in enumerate(legs):
        c.execute('INSERT INTO train_list (yavka_time_stamp, type, line, number, uchastok, weight, os, seria_lok, departure, arrival, haul_length, st_start, st_end, train_ud, common_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                  (ms(a), l['t'], i, l.get('n', ''), l['u'], l.get('w', ''), l.get('os', ''), l.get('s', 0), ms(l['d']) if l.get('d') else 0, ms(l['r']) if l.get('r') else 0,
                   120, l['a'], l['b'], l.get('ud', ''), cur.lastrowid))

# старые поездки — чтобы таблицы заняли много страниц
start = D.datetime(2025, 1, 1, 8, 0)
for i in range(400):
    a = start + D.timedelta(days=i // 2, hours=12 * (i % 2))
    b = a + D.timedelta(hours=7, minutes=i % 50)
    trip(a.strftime('%Y-%m-%d %H:%M'), b.strftime('%Y-%m-%d %H:%M'), [{'t': 1, 'u': 1 + i % 2, 'a': 'Сосновка' if i % 2 == 0 else 'Ольховка', 'b': 'ольховка' if i % 2 == 0 else 'Сосновка', 'w': 5000 + i, 'os': 200, 'ud': 50, 'n': 2000 + i}])

trip('2026-10-01 08:00', '2026-10-01 16:30', [{'t': 1, 'u': 1, 'a': 'Сосновка', 'b': 'ольховка', 'w': 6100, 'os': 240, 'ud': 60, 'n': 2801, 's': 2}], notes='Заметка ' + 'длинная ' * 500)
trip('2026-10-03 20:00', '2026-10-04 03:00', [{'t': 3, 'u': 2, 'a': 'Ольховка', 'b': 'Сосновка', 'n': 4902}])
trip('2026-10-05 10:00', '2026-10-05 14:00', [{'t': 9, 'u': 1, 'a': 'Сосновка', 'b': 'Ольховка', 'n': 6515}], num='')
trip('2026-10-07 06:00', '2026-10-07 18:00', [{'t': 9, 'u': 1, 'a': 'Сосновка', 'b': 'Ольховка', 'n': 144, 'd': '2026-10-07 06:30', 'r': '2026-10-07 09:00'},
                                              {'t': 1, 'u': 2, 'a': 'Ольховка', 'b': 'Сосновка', 'w': 5500, 'os': 220, 'ud': 55, 'n': 2133}])
trip('2026-10-09 06:00', '2026-10-09 18:00', [{'t': 9, 'u': 1, 'a': 'Сосновка', 'b': 'Ольховка', 'n': 8809}, {'t': 1, 'u': 2, 'a': 'Ольховка', 'b': 'Сосновка', 'w': 5400, 'os': 216, 'ud': 54}])
trip('2026-10-11 00:00', '2026-10-11 20:00', [{'t': 1, 'u': 1, 'a': 'Сосновка', 'b': 'Ольховка', 'w': 5200}, {'t': 4, 'u': 3, 'a': 'Ольховка', 'b': 'Берёзово', 'w': 3000}])
trip('2026-10-13 08:00', '2026-10-13 16:00', [{'t': 1, 'u': 1, 'a': 'Сосновка', 'b': 'Ольховка'}], deleted=1)
trip('2026-10-25 08:00', '2026-10-25 16:00', [{'t': 1, 'u': 1, 'a': 'Сосновка', 'b': 'Ольховка'}])
c.commit()
c.execute('VACUUM')
c.close()
print(OUT, os.path.getsize(OUT))
