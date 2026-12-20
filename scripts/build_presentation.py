from pathlib import Path

import qrcode
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt


OUT = Path(__file__).resolve().parents[1] / "docs" / "SplitFlow_defense.pptx"
QR_DIR = OUT.parent / ".presentation-assets"
PROJECT_URL = "https://split-flow-zeta.vercel.app"
GITHUB_URL = "https://github.com/Juthlern/SplitFlow"

NAVY = RGBColor(10, 25, 47)
NAVY_2 = RGBColor(18, 42, 72)
CREAM = RGBColor(248, 246, 239)
WHITE = RGBColor(255, 255, 255)
MUTED = RGBColor(174, 193, 211)
ORANGE = RGBColor(255, 146, 76)
MINT = RGBColor(101, 209, 177)
RED = RGBColor(244, 113, 113)
INK = RGBColor(24, 39, 58)


prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
blank = prs.slide_layouts[6]


def shape(slide, kind, x, y, w, h, fill, line=None, radius=False):
    sh = slide.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
    sh.fill.solid()
    sh.fill.fore_color.rgb = fill
    sh.line.color.rgb = line or fill
    if radius:
        sh.adjustments[0] = 0.12
    return sh


def text(slide, value, x, y, w, h, size=18, color=INK, bold=False, align=PP_ALIGN.LEFT,
         font="Aptos", valign=MSO_ANCHOR.TOP, margin=0.05):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.word_wrap = True
    tf.margin_left = Inches(margin)
    tf.margin_right = Inches(margin)
    tf.margin_top = Inches(margin)
    tf.margin_bottom = Inches(margin)
    tf.vertical_anchor = valign
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = value
    run.font.name = font
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    return box


def rich_lines(slide, lines, x, y, w, h, size=17, color=INK, gap=7):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.clear()
    tf.word_wrap = True
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = line
        p.font.name = "Aptos"
        p.font.size = Pt(size)
        p.font.color.rgb = color
        p.space_after = Pt(gap)
        p.level = 0
    return box


def base(slide, number, title, kicker=None, light=False):
    bg = CREAM if light else NAVY
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = bg
    text(slide, "SPLITFLOW", 0.55, 0.35, 1.7, 0.25, 10, ORANGE, True)
    text(slide, f"{number:02d}", 12.2, 0.35, 0.55, 0.25, 10, MUTED if not light else NAVY_2, True, PP_ALIGN.RIGHT)
    text(slide, title, 0.55, 0.82, 11.7, 0.65, 29, INK if light else WHITE, True)
    if kicker:
        text(slide, kicker, 0.58, 1.52, 11.6, 0.32, 12, NAVY_2 if light else MUTED)
    shape(slide, MSO_SHAPE.RECTANGLE, 0.55, 7.12, 12.2, 0.015, ORANGE)


def pill(slide, label, x, y, w, color=ORANGE, fg=NAVY):
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, 0.38, color, color, True)
    text(slide, label, x, y + 0.035, w, 0.25, 10, fg, True, PP_ALIGN.CENTER, margin=0)


def card(slide, x, y, w, h, title, body, accent=ORANGE, light=False):
    fill = WHITE if light else NAVY_2
    title_color = INK if light else WHITE
    body_color = NAVY_2 if light else MUTED
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h, fill, fill, True)
    shape(slide, MSO_SHAPE.RECTANGLE, x, y, 0.07, h, accent)
    text(slide, title, x + 0.25, y + 0.2, w - 0.4, 0.35, 16, title_color, True)
    text(slide, body, x + 0.25, y + 0.72, w - 0.42, h - 0.85, 13, body_color)


def add_notes(slide, note):
    # python-pptx does not expose a stable notes API; speaker text stays in the Markdown companion.
    return note


def qr_code(value, filename):
    QR_DIR.mkdir(exist_ok=True)
    path = QR_DIR / filename
    code = qrcode.QRCode(version=3, error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=12, border=2)
    code.add_data(value)
    code.make(fit=True)
    code.make_image(fill_color="black", back_color="white").save(path)
    return path


# 1 — cover
slide = prs.slides.add_slide(blank)
slide.background.fill.solid(); slide.background.fill.fore_color.rgb = NAVY
shape(slide, MSO_SHAPE.OVAL, 10.1, -0.75, 4.1, 4.1, NAVY_2)
shape(slide, MSO_SHAPE.OVAL, 10.85, 0.02, 2.45, 2.45, ORANGE)
shape(slide, MSO_SHAPE.OVAL, 11.45, 0.64, 1.25, 1.25, NAVY)
text(slide, "SPLITFLOW", 0.72, 0.62, 2.2, 0.3, 12, ORANGE, True)
text(slide, "Общие расходы\nбез ручных таблиц", 0.72, 1.52, 8.8, 1.65, 39, WHITE, True)
text(slide, "Функциональный MVP для групп, поездок и общего бюджета", 0.78, 3.55, 7.5, 0.45, 18, MUTED)
pill(slide, "MVP • ЗАЩИТА", 0.78, 4.45, 1.85)
text(slide, "Next.js  ·  TypeScript  ·  Supabase  ·  Vercel", 0.78, 5.3, 6.8, 0.3, 13, MUTED)
text(slide, "2026", 11.75, 6.72, 0.9, 0.3, 11, MUTED, True, PP_ALIGN.RIGHT)
add_notes(slide, "Открытие: что делает SplitFlow и для кого он нужен.")

# 2 — problem / solution
slide = prs.slides.add_slide(blank)
base(slide, 2, "От ручных таблиц к одному понятному экрану", "Пользовательский сценарий: группа фиксирует расходы и видит общий баланс", light=True)
card(slide, 0.7, 2.15, 5.7, 3.65, "Проблема", "Расходы живут в таблицах и переписке.\n\nНужно вручную помнить, кто заплатил, кто участвовал и кто уже вернул деньги. Ошибка в одной строке меняет баланс всей группы.", RED, True)
card(slide, 6.95, 2.15, 5.7, 3.65, "Решение SplitFlow", "Общий дашборд объединяет журнал расходов, долги, бюджет и подсказки.\n\nСистема сама рассчитывает доли, сохраняет историю и показывает следующий понятный шаг.", MINT, True)
pill(slide, "СЕМЬЯ", 1.0, 6.25, 1.0, NAVY_2, WHITE)
pill(slide, "ДРУЗЬЯ", 2.2, 6.25, 1.1, NAVY_2, WHITE)
pill(slide, "ПОЕЗДКА", 3.5, 6.25, 1.2, NAVY_2, WHITE)
pill(slide, "ОБЩИЙ БЮДЖЕТ", 10.1, 6.25, 1.9, ORANGE, NAVY)

# 3 — features
slide = prs.slides.add_slide(blank)
base(slide, 3, "Полный пользовательский цикл", "От приглашения до понятного возврата", light=False)
steps = [
    ("01", "Войти", "Сессия и профиль"),
    ("02", "Создать группу", "Код приглашения"),
    ("03", "Записать расход", "Плательщик и доли"),
    ("04", "Увидеть баланс", "Долги и бюджет"),
    ("05", "Закрыть долг", "Факт возврата"),
]
for i, (n, title, body) in enumerate(steps):
    x = 0.75 + i * 2.48
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, 2.45, 2.05, 2.45, NAVY_2, NAVY_2, True)
    text(slide, n, x + 0.2, 2.7, 0.5, 0.3, 13, ORANGE, True)
    text(slide, title, x + 0.2, 3.2, 1.65, 0.55, 17, WHITE, True)
    text(slide, body, x + 0.2, 4.05, 1.65, 0.45, 12, MUTED)
    if i < 4:
        text(slide, "→", x + 2.12, 3.45, 0.35, 0.4, 20, ORANGE, True, PP_ALIGN.CENTER)
text(slide, "Группы  ·  расходы  ·  возвраты  ·  бюджет  ·  диаграммы  ·  AI", 1.25, 6.05, 10.8, 0.35, 15, WHITE, True, PP_ALIGN.CENTER)

# 4 — finance
slide = prs.slides.add_slide(blank)
base(slide, 4, "Финансовое ядро считает в копейках", "Детерминированные расчёты остаются под контролем сервера")
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 0.72, 2.1, 5.25, 3.9, NAVY_2, NAVY_2, True)
text(slide, "Пример", 1.05, 2.42, 1.2, 0.3, 13, ORANGE, True)
text(slide, "Расход 1 200 ₽\nна A, B и C", 1.05, 2.9, 3.9, 0.8, 24, WHITE, True)
text(slide, "Доли: 400 ₽  /  400 ₽  /  400 ₽", 1.05, 4.05, 4.4, 0.35, 14, MUTED)
shape(slide, MSO_SHAPE.RECTANGLE, 1.05, 4.75, 4.45, 0.02, ORANGE)
text(slide, "A заплатил 1 200 ₽  →  баланс A: +800 ₽", 1.05, 5.05, 4.5, 0.4, 15, MINT, True)
card(slide, 6.55, 2.1, 2.85, 1.5, "Целые копейки", "Без плавающих рублей и скрытого округления.", ORANGE)
card(slide, 9.75, 2.1, 2.85, 1.5, "Стабильные доли", "Остаток распределяется по каноническому порядку.", MINT)
card(slide, 6.55, 3.95, 2.85, 1.5, "Атомарная запись", "Расход и его доли сохраняются вместе.", ORANGE)
card(slide, 9.75, 3.95, 2.85, 1.5, "История не меняется", "Новый участник не пересчитывает прошлые расходы.", MINT)
text(slide, "Сумма 1,01 ₽ для трёх участников → 0,34 ₽ / 0,34 ₽ / 0,33 ₽", 6.65, 6.1, 5.7, 0.35, 13, MUTED, True)

# 5 — budget
slide = prs.slides.add_slide(blank)
base(slide, 5, "Бюджет показывает темп, а не обещания", "Прогноз — объяснимая статистическая оценка по фактическим расходам")
text(slide, "Лимит месяца", 0.85, 2.15, 2.0, 0.3, 13, MUTED)
text(slide, "3 000 ₽", 0.85, 2.52, 2.5, 0.6, 28, WHITE, True)
text(slide, "Потрачено 1 950 ₽", 0.85, 3.38, 2.5, 0.3, 14, MINT, True)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 0.85, 4.05, 4.15, 0.28, NAVY_2, NAVY_2, True)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 0.85, 4.05, 2.7, 0.28, ORANGE, ORANGE, True)
text(slide, "65%", 5.15, 3.98, 0.7, 0.35, 13, ORANGE, True)
text(slide, "80% — порог предупреждения", 0.85, 4.7, 3.7, 0.3, 13, MUTED)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 6.15, 2.05, 6.1, 3.75, WHITE, WHITE, True)
text(slide, "Накопленные расходы", 6.5, 2.37, 2.7, 0.3, 15, INK, True)
for i, height in enumerate([0.48, 0.72, 1.05, 1.42, 1.82, 2.28]):
    x = 6.6 + i * 0.82
    shape(slide, MSO_SHAPE.RECTANGLE, x, 5.25 - height, 0.48, height, ORANGE if i == 5 else NAVY_2)
    text(slide, str(i + 1), x, 5.38, 0.48, 0.2, 10, NAVY_2, False, PP_ALIGN.CENTER, margin=0)
shape(slide, MSO_SHAPE.RECTANGLE, 6.55, 3.4, 4.8, 0.025, RED)
text(slide, "Прогноз появляется только при достаточной истории.\nЕсли данных мало — приложение говорит об этом прямо.", 6.5, 6.08, 5.9, 0.5, 13, MUTED)

# 6 — AI
slide = prs.slides.add_slide(blank)
base(slide, 6, "AI формулирует выводы, но не подменяет расчёты", "Безопасный контур: агрегаты → модель → проверенный текст")
for i, (title, body, accent) in enumerate([
    ("1. Сервер", "Считает суммы,\nбалансы и прогноз", MINT),
    ("2. Контекст", "Передаёт категории,\nчастоты и агрегаты", ORANGE),
    ("3. Модель", "Формулирует\nрекомендацию", MINT),
    ("4. UI", "Показывает источник\nи даёт редактировать", ORANGE),
]):
    x = 0.78 + i * 3.12
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, 2.45, 2.45, 1.65, NAVY_2, NAVY_2, True)
    text(slide, title, x + 0.2, 2.72, 2.05, 0.3, 15, accent, True)
    text(slide, body, x + 0.2, 3.25, 2.05, 0.55, 14, WHITE, True)
    if i < 3:
        text(slide, "→", x + 2.55, 3.0, 0.42, 0.4, 21, ORANGE, True, PP_ALIGN.CENTER)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 1.15, 5.05, 11.0, 0.95, RGBColor(37, 61, 88), RGBColor(37, 61, 88), True)
text(slide, "Имена, email, описания покупок и секреты не передаются модели", 1.45, 5.35, 10.4, 0.3, 16, WHITE, True, PP_ALIGN.CENTER)
text(slide, "GigaChat  ·  mock  ·  статистический fallback  ·  локальный шаблон напоминания", 1.15, 6.35, 11, 0.3, 12, MUTED, False, PP_ALIGN.CENTER)

# 7 — architecture
slide = prs.slides.add_slide(blank)
base(slide, 7, "Доступ защищён на двух уровнях", "Проверка членства есть и в серверном коде, и в PostgreSQL")
items = [
    ("Браузер", "Русский UI\nсессия пользователя", 0.8, MINT),
    ("Next.js", "Server Actions\nпроверка входа", 3.45, ORANGE),
    ("Supabase Auth", "JWT и профили\nбез service key", 6.1, MINT),
    ("PostgreSQL", "RLS по членству\nатомарные RPC", 8.75, ORANGE),
]
for i, (title, body, x, accent) in enumerate(items):
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, 2.55, 2.25, 1.5, NAVY_2, NAVY_2, True)
    text(slide, title, x + 0.18, 2.8, 1.9, 0.3, 15, accent, True)
    text(slide, body, x + 0.18, 3.27, 1.9, 0.45, 13, WHITE, True)
    if i < 3:
        text(slide, "→", x + 2.32, 3.05, 0.35, 0.4, 20, ORANGE, True, PP_ALIGN.CENTER)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 2.15, 5.1, 9.1, 0.85, WHITE, WHITE, True)
text(slide, "Чужая группа не читается и не изменяется даже при прямом API-запросе", 2.45, 5.39, 8.5, 0.3, 15, INK, True, PP_ALIGN.CENTER)
text(slide, "В демонстрации: вторая сессия видит общую историю, посторонний аккаунт получает отказ.", 1.2, 6.35, 10.9, 0.3, 13, MUTED, False, PP_ALIGN.CENTER)

# 8 — detailed architecture
slide = prs.slides.add_slide(blank)
base(slide, 8, "Архитектура: данные проходят проверяемый контур", "Клиент показывает результат, сервер и база принимают решения", light=True)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 0.72, 2.15, 2.15, 1.35, WHITE, WHITE, True)
text(slide, "Браузер", 0.95, 2.42, 1.7, 0.3, 16, INK, True, PP_ALIGN.CENTER)
text(slide, "UI · cookie-сессия", 0.95, 2.92, 1.7, 0.25, 12, NAVY_2, False, PP_ALIGN.CENTER)
text(slide, "→", 2.98, 2.57, 0.45, 0.4, 22, ORANGE, True, PP_ALIGN.CENTER)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 3.45, 2.15, 2.55, 1.35, NAVY_2, NAVY_2, True)
text(slide, "Next.js", 3.7, 2.42, 2.05, 0.3, 16, ORANGE, True, PP_ALIGN.CENTER)
text(slide, "Server Actions · API\nпроверка сессии", 3.7, 2.88, 2.05, 0.42, 11, WHITE, False, PP_ALIGN.CENTER)
text(slide, "→", 6.08, 2.57, 0.45, 0.4, 22, ORANGE, True, PP_ALIGN.CENTER)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 6.55, 2.15, 2.55, 1.35, WHITE, WHITE, True)
text(slide, "Supabase Auth", 6.78, 2.42, 2.1, 0.3, 15, INK, True, PP_ALIGN.CENTER)
text(slide, "JWT · профили", 6.78, 2.92, 2.1, 0.25, 12, NAVY_2, False, PP_ALIGN.CENTER)
text(slide, "→", 9.18, 2.57, 0.45, 0.4, 22, ORANGE, True, PP_ALIGN.CENTER)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 9.65, 2.15, 2.75, 1.35, NAVY_2, NAVY_2, True)
text(slide, "PostgreSQL", 9.9, 2.42, 2.25, 0.3, 16, MINT, True, PP_ALIGN.CENTER)
text(slide, "RLS · RPC · транзакции", 9.9, 2.92, 2.25, 0.25, 11, WHITE, False, PP_ALIGN.CENTER)
card(slide, 1.0, 4.35, 3.35, 1.3, "Финансовое ядро", "Копейки, балансы, доли и прогноз — детерминированно.", MINT, True)
card(slide, 4.98, 4.35, 3.35, 1.3, "AI-контур", "Только агрегаты; GigaChat/mock; проверенный fallback.", ORANGE, True)
card(slide, 8.96, 4.35, 3.35, 1.3, "Изоляция", "Членство проверяет сервер и PostgreSQL RLS.", MINT, True)
text(slide, "Сервисный ключ не попадает в браузер · запись расхода и долей атомарна", 1.0, 6.25, 11.35, 0.3, 13, NAVY_2, True, PP_ALIGN.CENTER)

# 9 — demo timeline
slide = prs.slides.add_slide(blank)
base(slide, 9, "Live-demo за пять минут", "Показываем один сквозной сценарий, а не набор разрозненных экранов", light=True)
timeline = [
    ("00:00", "Вход", "Анна открывает демонстрационную группу"),
    ("00:40", "Расход", "Добавляем покупку и видим доли"),
    ("01:40", "Долги", "Показываем 650 ₽ и возврат"),
    ("02:30", "Бюджет", "Диаграмма, остаток, прогноз"),
    ("03:20", "AI", "Анализ, источник mock, рекомендация"),
    ("04:20", "Напоминание", "Редактируем и копируем текст"),
]
for i, (timecode, title, body) in enumerate(timeline):
    x = 0.75 + (i % 3) * 4.15
    y = 2.25 + (i // 3) * 1.75
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, y, 3.55, 1.25, WHITE, WHITE, True)
    text(slide, timecode, x + 0.2, y + 0.2, 0.75, 0.25, 11, ORANGE, True)
    text(slide, title, x + 1.05, y + 0.18, 2.2, 0.3, 15, INK, True)
    text(slide, body, x + 1.05, y + 0.62, 2.2, 0.32, 11, NAVY_2)
pill(slide, "ВТОРАЯ СЕССИЯ → ИЗОЛЯЦИЯ", 4.45, 6.2, 4.45, NAVY_2, WHITE)

# 10 — verification
slide = prs.slides.add_slide(blank)
base(slide, 10, "MVP проверен на уровне кода и сценария", "Факты, которые можно показать комиссии", light=False)
metrics = [
    ("166", "unit-тестов", MINT),
    ("4/4", "проверки CI", ORANGE),
    ("13/13", "таблиц с RLS", MINT),
    ("7", "миграций Supabase", ORANGE),
]
for i, (value, label, accent) in enumerate(metrics):
    x = 0.78 + i * 3.08
    shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, x, 2.3, 2.62, 1.55, NAVY_2, NAVY_2, True)
    text(slide, value, x + 0.15, 2.55, 2.3, 0.55, 28, accent, True, PP_ALIGN.CENTER)
    text(slide, label, x + 0.15, 3.25, 2.3, 0.25, 12, WHITE, True, PP_ALIGN.CENTER)
checks = ["lint", "typecheck", "unit tests", "production build"]
for i, label in enumerate(checks):
    x = 1.05 + i * 2.95
    shape(slide, MSO_SHAPE.OVAL, x, 4.75, 0.38, 0.38, MINT)
    text(slide, "✓", x, 4.77, 0.38, 0.25, 12, NAVY, True, PP_ALIGN.CENTER, margin=0)
    text(slide, label, x + 0.52, 4.82, 1.9, 0.25, 13, WHITE, True)
text(slide, "Автономный стенд проверяет расходы, доли, возвраты, бюджет, AI/fallback и изоляцию.", 1.0, 6.1, 11.3, 0.35, 14, MUTED, False, PP_ALIGN.CENTER)

# 11 — close
slide = prs.slides.add_slide(blank)
slide.background.fill.solid(); slide.background.fill.fore_color.rgb = NAVY
text(slide, "SPLITFLOW", 0.72, 0.6, 2.2, 0.3, 12, ORANGE, True)
text(slide, "Готовы показать MVP", 0.72, 1.25, 6.4, 0.65, 32, WHITE, True)
text(slide, "Проверяемые расчёты. Понятный интерфейс.\nAI с контролируемыми границами.", 0.78, 2.18, 5.9, 0.85, 18, MUTED)
card(slide, 0.78, 3.55, 2.75, 1.2, "Сейчас", "Функциональный MVP и автономная защита", MINT)
card(slide, 3.78, 3.55, 2.75, 1.2, "Дальше", "Пилот, обратная связь, UX-доработки", ORANGE)
card(slide, 6.78, 3.55, 2.75, 1.2, "Ограничения", "RUB, ручные возвраты, без автосообщений", MINT)
project_qr = qr_code(PROJECT_URL, "project-qr.png")
github_qr = qr_code(GITHUB_URL, "github-qr.png")
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 9.95, 1.25, 1.42, 3.85, WHITE, WHITE, True)
shape(slide, MSO_SHAPE.ROUNDED_RECTANGLE, 11.55, 1.25, 1.42, 3.85, WHITE, WHITE, True)
slide.shapes.add_picture(str(project_qr), Inches(10.08), Inches(1.48), width=Inches(1.16), height=Inches(1.16))
slide.shapes.add_picture(str(github_qr), Inches(11.68), Inches(1.48), width=Inches(1.16), height=Inches(1.16))
text(slide, "ПРОЕКТ", 10.02, 2.83, 1.28, 0.25, 9, INK, True, PP_ALIGN.CENTER, margin=0)
text(slide, "GITHUB", 11.62, 2.83, 1.28, 0.25, 9, INK, True, PP_ALIGN.CENTER, margin=0)
text(slide, "split-flow-zeta.\nvercel.app", 10.02, 3.28, 1.28, 0.5, 8, NAVY_2, False, PP_ALIGN.CENTER, margin=0)
text(slide, "github.com/\nJuthlern/SplitFlow", 11.62, 3.28, 1.28, 0.5, 8, NAVY_2, False, PP_ALIGN.CENTER, margin=0)
text(slide, "Откройте камерой телефона", 10.02, 4.35, 2.95, 0.25, 8, MUTED, False, PP_ALIGN.CENTER, margin=0)
text(slide, "Вопросы?", 0.78, 6.55, 4.0, 0.45, 24, ORANGE, True)

prs.save(OUT)
print(OUT)
