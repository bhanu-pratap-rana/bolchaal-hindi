// Course data: a small index (course.json) plus one file per lesson, loaded on demand.
// index.html starts the first requests before any module has loaded (window.bchBoot); they are used once, here.
const boot = window.bchBoot || {};
const early = (key, id) => { const b = boot[key]; if (!b || (id && b.id !== id)) return null; boot[key] = null; return b.res; };
let coursePromise;
const lessons = new Map();

export function loadCourse() {
  coursePromise ||= (early('course') || fetch('data/course.json', { cache: 'no-cache' })).then((r) => {
    if (!r.ok) throw new Error(`course.json ${r.status}`);
    return r.json();
  });
  return coursePromise;
}

export function loadLesson(id) {
  if (!lessons.has(id)) {
    lessons.set(id, (early('lesson', id) || fetch(`data/lessons/${id}.json`)).then((r) => {
      if (!r.ok) throw new Error(`${id}.json ${r.status}`);
      return r.json();
    }).catch((e) => { lessons.delete(id); throw e; }));
  }
  return lessons.get(id);
}

/** Text of a line for the chosen learner variant ('m' | 'f') */
export function lineText(line, v) {
  if (v === 'f' && line.f) return { hi: line.f.hi, roman: line.f.roman, en: line.f.en || line.en, fem: true };
  return { hi: line.hi, roman: line.roman, en: line.en, fem: false };
}

/** Every file a lesson needs for one learner variant (scenes, word clips, photos), for offline packs */
export function lessonFiles(lesson, v) {
  const urls = new Set(lesson.scenes.map((s) => 'media/' + (s.variants[v] || s.variants.m).audio));
  for (const w of lesson.vocab || []) if (w.audio) urls.add('media/' + w.audio);
  return [...urls, ...(lesson.photos || [])];
}
