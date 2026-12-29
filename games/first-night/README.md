# Перша ніч

Поїздка вузькими вуличками в перші години зомбі-апокаліпсису. Сутінки, дощ, гроза.

- Керування: ліворуч кермо (потягни пальцем), праворуч газ і гальмо. На клавіатурі WASD або стрілки.
- Очки за відстань і збитих зомбі. За людину знімається 100 очок. Зомбі, що обліпили машину, поступово її ламають; якщо відірватися, стан потроху відновлюється.
- Укушена людина падає й за кілька секунд встає вже зомбі.

## Що всередині
- `city.ts`: нескінченне місто з номера кварталу (будівлі, вітрини, люки, витяжки, кондиціонери, ліхтарі)
- `car.ts`: фізика їзди; `crowd.ts`: люди та зомбі (скелетна анімація на GPU); `props.ts`: баки, сміття, листя, покинуті авто, ліхтарі
- `render.ts`: AO і екранне глобальне освітлення, SSR на мокрій дорозі, туман зі світлом ліхтарів, bloom, плівка, MSAA + FXAA
- `fx.ts`: дим, пара, дощ, блискавка; `sound.ts`: звук
- `tools/`: скрипти, якими зроблено моделі (Blender/bpy) і звук; для гри вони не потрібні

Рівень графіки «Авто» сам знижує роздільність, якщо кадрів замало. Адреса з `#test` вимикає цикл гри й відкриває `window.G` для перевірок.
Джерела й ліцензії: [CREDITS.md](CREDITS.md).

## Performance rules

- Everything past `Quality.far` is hidden: `render.ts` fades geometry into the sky colour before that distance, `VIEW`/`seen()` in `city.ts` cull chunks, props and people there.
- Street lamps are not three.js lights. They are one small loop appended to `ShaderChunk.lights_fragment_end` (`materials.ts`), so every lit material must go through `patch()` or `lit()` to receive the uniforms. Only the headlights and the sky cast shadows.
- `buildChunk` is a generator: `City.update` spends about 1.6 ms per step on it.
- People switch to the `lod` mesh from `tools/build_people.py` beyond `Quality.lod`, and always cast its shadow; the car casts the shadow of a simple proxy (`shadowOnly`).
- "Авто" graphics moves along `LADDER` in `main.ts` by measured frame time and remembers the level.
