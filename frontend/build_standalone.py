#!/usr/bin/env python3
"""Build mand-photo-db.html: generate 90-day dataset + inject photos."""
import base64, glob, json, os, random, re
from datetime import date, timedelta

random.seed(2026)

# ---------- photo selection (verified construction shots) ----------
CHOSEN = ['c58','c21','c68','c20','c03','c02','c61','c41','c05','c17','c54','c59',
          'c28','c16','c01','c27','c71','c23','c60','c22','c10','c72','c31','c69',
          'c30','c40','c36','c37','c35','c76']
photos = {}
for f in glob.glob('cand/*.jpg'):
    key = os.path.basename(f).split('_')[0]
    if key in CHOSEN:
        b64 = base64.b64encode(open(f, 'rb').read()).decode()
        photos[key] = {"src": "data:image/jpeg;base64," + b64}
missing = [k for k in CHOSEN if k not in photos]
assert not missing, missing

# ---------- phases: (name, workdays, pct_target, cost_range, photo pool) ----------
# pool entries: (img, caption, tags)
PHASES = [
 ("Site setup", 3, 3, (800, 1500), [
   ("c58", "Existing conditions — the old house before work begins", ["sitework","before","exterior"]),
   ("c21", "Site facilities delivered and set", ["sitework","equipment"]),
   ("c68", "Interior existing conditions — kitchen slated for demo", ["sitework","before","kitchen","interior"]),
 ]),
 ("Demolition", 6, 8, (1500, 2600), [
   ("c20", "Excavator taking down the rear wall", ["demolition","equipment","exterior"]),
   ("c03", "Structure coming down, debris sorted for recycling", ["demolition","equipment","exterior"]),
   ("c20", "Last section of the old structure falling", ["demolition","equipment"]),
   ("c03", "Demo nearly complete — foundation exposed", ["demolition","equipment"]),
 ]),
 ("Excavation", 5, 14, (1800, 3200), [
   ("c02", "Excavator cutting the new foundation trench", ["excavation","equipment","dirt"]),
   ("c61", "Loader moving spoil off the pad", ["excavation","equipment"]),
   ("c41", "Clearing and grubbing at the back lot line", ["excavation","clearing","equipment"]),
   ("c02", "Footing trenches squared to grade", ["excavation","equipment"]),
 ]),
 ("Foundation", 8, 24, (2500, 4200), [
   ("c05", "Piling rig setting the deep foundations", ["foundation","concrete","equipment"]),
   ("c17", "Crew placing concrete at the footings", ["foundation","concrete"]),
   ("c05", "Last piles going in on the north side", ["foundation","concrete","equipment"]),
   ("c17", "Stem walls poured and curing", ["foundation","concrete"]),
 ]),
 ("Framing", 12, 40, (2200, 3800), [
   ("c54", "First-floor walls framed on the new slab", ["framing","carpentry","structure"]),
   ("c59", "Sheathing going on ahead of the weather", ["framing","carpentry"]),
   ("c28", "Roof structure — rafters fanned at the hip", ["framing","carpentry","roofing"]),
   ("c16", "Crane setting the ridge beam", ["framing","crane","equipment"]),
   ("c01", "Crane arriving for truss day", ["framing","crane","equipment"]),
   ("c54", "Second-floor framing complete, house standing full height", ["framing","carpentry","structure"]),
   ("c59", "Wall sheathing wrapping the corner", ["framing","carpentry"]),
 ]),
 ("Roofing", 6, 50, (2600, 4000), [
   ("c27", "Roofer torching down the underlayment", ["roofing","exterior"]),
   ("c71", "Working the roof edge at the eave", ["roofing","exterior"]),
   ("c27", "Field membrane complete, flashing next", ["roofing","exterior"]),
 ]),
 ("Masonry & exterior", 7, 58, (1800, 3000), [
   ("c23", "Bricklayers raising the veneer corner", ["masonry","brick","exterior"]),
   ("c60", "Exterior openings trimmed and siding patched", ["siding","exterior"]),
   ("c23", "Brick coursing past the window heads", ["masonry","brick","exterior"]),
   ("c60", "South elevation ready for paint", ["siding","exterior"]),
 ]),
 ("Systems", 7, 66, (2000, 3400), [
   ("c22", "Site engineer checking rough-in samples", ["systems","interior"]),
   ("c10", "Hoisting gear rigged for the mechanical set", ["systems","equipment"]),
   ("c72", "Insulation batts going into the open walls", ["insulation","systems","interior"]),
   ("c22", "Rough-in inspection walk", ["systems","interior"]),
   ("c72", "Attic insulation topped up to spec", ["insulation","interior"]),
 ]),
 ("Drywall", 6, 74, (1800, 2800), [
   ("c31", "Board stock moving to the upstairs rooms", ["drywall","interior"]),
   ("c69", "Taped and coated — walls ready for sanding", ["drywall","interior"]),
   ("c31", "Hanging the last closet ceilings", ["drywall","interior"]),
   ("c69", "Skim coat done, primer tomorrow", ["drywall","interior","paint"]),
 ]),
 ("Interior finishes", 10, 91, (1600, 3000), [
   ("c40", "Paint room — first color coat on new walls", ["paint","interior"]),
   ("c30", "Finish crew detailing the wall returns", ["interior","paint"]),
   ("c36", "Tile floor set in the entry", ["tile","flooring","interior"]),
   ("c37", "Wood paneling and trim oiled and done", ["interior","flooring","trim"]),
   ("c40", "Second coat and ceiling cut-ins", ["paint","interior"]),
   ("c36", "Bath mosaic grouted", ["tile","bath","interior"]),
 ]),
 ("Punch list & landscaping", 7, 100, (900, 2000), [
   ("c76", "New porch steps finished in stone and cedar", ["landscaping","porch","exterior","punchlist"]),
   ("c35", "Front garden planted — house ready for handover", ["landscaping","exterior","punchlist"]),
   ("c76", "Entry walk sealed and swept", ["landscaping","porch","punchlist"]),
   ("c35", "Final exterior shot — job complete", ["landscaping","exterior","punchlist"]),
 ]),
]
assert sum(p[1] for p in PHASES) == 77, sum(p[1] for p in PHASES)

NOTES = {
 "Site setup": ["Mobilization: fencing, facilities, and utility locates.",
                "Survey stakes verified; protection on the neighbor side installed.",
                "Erosion control and site signage complete."],
 "Demolition": ["Structural demo with the excavator; debris hauled same day.",
                "Salvageable material tagged and set aside before machine work.",
                "Dust control running; neighbor-side windows protected.",
                "Demo passed the utility disconnect check."],
 "Excavation": ["Cut to grade and hauled spoil; trench lines squared.",
                "Compaction test on the pad came back good.",
                "Over-dig at the SE corner backfilled with engineered fill."],
 "Foundation": ["Piles driven to refusal; logs sent to the engineer.",
                "Footings formed and poured; pins set for the stem walls.",
                "Anchor bolts and hold-downs placed ahead of inspection.",
                "Foundation inspection PASSED."],
 "Framing":    ["Walls plumbed, lined, and braced by end of day.",
                "Truss package landed; crane day went clean.",
                "Sheathing nailed off per schedule; shear walls inspected.",
                "Window and door openings verified against the schedule."],
 "Roofing":    ["Underlayment down and dried-in before the afternoon heat.",
                "Flashing and penetrations detailed at the ridge.",
                "Roof passed the dry-in inspection."],
 "Masonry & exterior": ["Brick veneer coursing on the street elevation.",
                "Ties and flashing checked as the wall climbed.",
                "Siding repairs and exterior trim ahead of paint."],
 "Systems":    ["Electrical and plumbing rough-in in open walls.",
                "Panel set; circuits pulled and labeled.",
                "Insulation installed and ready for cover inspection.",
                "Rough-in inspections PASSED."],
 "Drywall":    ["Board hung and screwed off; taping started.",
                "Second coat on the long walls; corners detailed.",
                "Sanded, vacuumed, and released to the painters."],
 "Interior finishes": ["Primer and first color coats throughout.",
                "Tile set and grouted; floors protected for the trades.",
                "Trim carpentry and doors hung and adjusted.",
                "Final finish coats curing overnight."],
 "Punch list & landscaping": ["Punch-list walk with the owner; list closing fast.",
                "Hardscape and plantings in at the front yard.",
                "Final clean and systems demonstration.",
                "Job complete — keys handed over."],
}

CORE = ["Sofia", "Marcus", "Dana", "Ty"]
SUBS = {"Foundation": "Ridgeline Concrete", "Roofing": "Alvarez Roofing"}

# ---------- workday calendar: Jun 1 - Aug 29 2026, skip Sundays + Jul 4 ----------
workdays = []
d = date(2026, 6, 1)
while d <= date(2026, 8, 29):
    if d.weekday() != 6 and d != date(2026, 7, 4):
        workdays.append(d)
    d += timedelta(days=1)
assert len(workdays) == 77, len(workdays)

def weather_for(d):
    m = d.month
    lo_hi = {6: (72, 88), 7: (78, 95), 8: (76, 93)}[m]
    r = random.random()
    cond = 'sunny' if r < .45 else 'partly' if r < .75 else 'cloudy' if r < .85 else 'rain' if r < .95 else 'storm'
    hi = random.randint(*lo_hi)
    if cond in ('rain', 'storm'): hi -= random.randint(4, 8)
    lo = hi - random.randint(12, 18)
    return [cond, hi, lo]

days_out = []
wi = 0
pct_prev = 0.0
for name, count, target, (clo, chi), pool in PHASES:
    notes = NOTES[name]
    pool_i = 0
    for i in range(count):
        d = workdays[wi]; wi += 1
        n = (d - date(2026, 6, 1)).days + 1
        w = weather_for(d)
        sat = d.weekday() == 5
        if w[0] in ('rain', 'storm'):
            h = random.randint(4, 7)
        elif sat:
            h = random.randint(5, 7)
        else:
            h = random.randint(8, 10)
        cost = int(round(random.uniform(clo, chi) * (h / 9.0), -1))
        crew = ["Jeremy"] + random.sample(CORE, random.randint(1, 3) if sat else random.randint(2, 4))
        if name in SUBS and i < count - 1:
            crew.append(SUBS[name])
        pct = round(pct_prev + (target - pct_prev) * (i + 1) / count)
        ph = [list(pool[pool_i % len(pool)])]; pool_i += 1
        if i == 0 or (i % 4 == 3 and len(pool) > 1):
            ph.append(list(pool[pool_i % len(pool)])); pool_i += 1
        note = notes[i % len(notes)]
        if w[0] in ('rain', 'storm'):
            note += " Weather shortened the day."
        days_out.append({"d": d.isoformat(), "w": w, "h": h, "c": cost,
                         "crew": crew, "phase": name, "notes": note,
                         "ph": ph, "p": pct, "n": n})
    pct_prev = target

days_out[-1]["p"] = 100

# JS object literal with unquoted short keys is fine as JSON too
days_js = json.dumps(days_out, separators=(',', ':'))

# ---------- inject into template ----------
tpl = open('mand-photo-db.template.html').read()
tpl, nsub = re.subn(r'const DAYS = \[.*?\n\];', 'const DAYS = __DAYS_DATA__;', tpl, count=1, flags=re.S)
assert nsub == 1
i = tpl.index('<script>')
head, script = tpl[:i], tpl[i:]
head = ''.join(c if ord(c) < 128 else '&#%d;' % ord(c) for c in head)
script = ''.join(c if ord(c) < 128 else '\\u%04x' % ord(c) for c in script)
jobs_js = json.dumps([{"id": "herron", "name": "Job 26-014 · The Herron House",
                       "address": "Full rebuild · 412 Linden Ave · 90-day schedule"}])
out = (head + script).replace('__PHOTO_DATA__', json.dumps(photos)).replace('__DAYS_DATA__', days_js) \
    .replace('__JOBS_DATA__', jobs_js).replace('__CURRENT_JOB__', 'herron').replace('__REMOTE__', 'false').replace('__ROLE__', 'owner')
open('mand-photo-db.html', 'w').write(out)
print('days:', len(days_out), '| photos:', len(photos),
      '| size:', os.path.getsize('mand-photo-db.html'),
      '| non-ascii:', sum(1 for c in out if ord(c) > 127))
print('pct curve:', [x['p'] for x in days_out[::8]], '... last:', days_out[-1]['p'])
print('total cost:', sum(x['c'] for x in days_out), '| total hrs:', sum(x['h'] for x in days_out),
      '| photo instances:', sum(len(x['ph']) for x in days_out))
