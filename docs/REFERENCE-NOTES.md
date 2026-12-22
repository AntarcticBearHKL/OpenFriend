# Reference notes — what was borrowed from which project

The reference clones live **outside** the app repository, under:

```
D:\Dev\temp\openfriend-refs\
```

See `MANIFEST.md` there for the exact commit and size of each clone.
They are read-only research copies; OpenFriend does not import them at runtime.
The goal was to take the strongest *product* ideas, not to vendor whole
frameworks.

| Reference project | What it does well | What is now in OpenFriend | What was left out / why |
|---|---|---|---|
| **Alps-Link/deepseek-whale-Desktop-pet** | Four DeepSeek whale forms, life state, memory, screen watching, reading | Q / medium / adult model forms; DeepSeek-whale persona and lorebook; life pacing; journal-like daily reflection; local-first data | Screen OCR/vision and reading now implemented in a simpler form |
| **Suiwan/whale-purse** | DeepSeek balance API, token usage, pricing, budget alerts | `src/main/deepseek.js` balance query; balance + token cards; 30s cache | Peak/off-peak price calculation and charts; can be added later |
| **kiyotakali/Miru** | AttentionEngine, SleepAgent, daily journal, core memory blocks, emotion valence/arousal, screen sensor | Valence/arousal/talkativity mood engine; daily journal; context attention decisions; local memory | Full screenshot vision and LLM-based attention ticks; privacy/GPU cost |
| **Alradyin/wallie-V2** | MoodEngine, `deep/glance/tangent/ignore/silence` attention, activity adaptation, silence beats | Mood engine; attention policy with cooldowns/budgets; coding/video/gaming context reactions; silence probability | Audio loopback, vision model, VTube Studio renderer; not needed for Live2D |
| **SillyTavern/SillyTavern** | World info / lorebook, character cards, prompt ordering | Keyword-triggered `lorebook` in persona + prompt injection; persona boundaries/style | Full card V3 import/export and branch/swipe UI; larger frontend feature |
| **moeru-ai/airi** | Provider abstraction, Live2D/VRM model switching, character cards, desktop tools | Model presets (Q/medium/adult), provider settings, local-first architecture, card-like persona | Games (Minecraft/Factorio), mobile, plugin ecosystem |
| **mem0ai/mem0** | Fact extraction, vector retrieval, dedupe | Fact/episode/commitment memory, dedupe, BGE vector retrieval, keyword+recency hybrid | No hosted Mem0 platform; local vectors in JSON |
| **getzep/graphiti** | Temporal facts with validity windows, contradiction handling | `validFrom/validTo/supersededBy`; automatic invalidation of conflicting facts | No graph DB; temporal model is simpler |
| **letta-ai/letta** | Self-editing core memory blocks | Roadmap: editable memory blocks | Adopting a runtime is heavier than the current JSON store |
| **Transformers.js + BGE-small-zh** | Local semantic embeddings | `src/main/embedding.js`, hybrid memory retrieval | Model cache ~100MB, downloaded on first use |
| **tesseract.js** | Local OCR | Screen reading / OCR companion | Vision-model description is optional |
| **TMElyralab/MuseTalk** | Real-time photoreal lip sync | Not used for Live2D; Live2D has native mouth params | Different avatar modality |
| **guansss/pixi-live2d-display** | PixiJS Live2D renderer | The actual renderer used in `assets/live2d/cubism4.min.js` | — |
| **Neko3000/deepseek-whalechan** | Consistent DeepSeek Whale-chan design/lore | Persona details: blue hair, whale tail, white rice, birthday 11-02 | Image generation/asset pipeline |
| **DSH plugins** (`whale-purse`, `dsh-whale-girl-live2d`, `dsh-pet-live2d`, `dsh-cyrene-balance`) | DeepSeek balance, pet UX, transparent window, model hot-swap | Balance card, model preset switcher | DSH-specific plugin plumbing |

## Concrete integration map

| OpenFriend file | Borrowed idea |
|---|---|
| `src/main/mood.js` | Wallie MoodEngine + Miru emotion inertia |
| `src/main/attention.js` | Wallie vision reaction policy + Miru attention cooldowns |
| `src/main/deepseek.js` | whale-purse balance endpoint |
| `src/main/prompts.js` | SillyTavern world-info matching |
| `src/main/companion.js` | DeepSeek-pet life/memory + Airi provider switching + attention |
| `src/main/screen.js` | Desktop capture + tesseract OCR + optional vision |
| `src/main/embedding.js` | Transformers.js BGE embeddings |
| `src/renderer/pet/live2d.js` | DeepSeek-pet expression names + pixi-live2d-display |
| `src/renderer/panel/` | whale-purse balance card + DeepSeek-pet model/form switcher |

## Deliberately not copied

- Game automation (Minecraft/Factorio): useful, but a separate subsystem and
  heavy runtime; not required for the companion loop.
- Graph DB: temporal fields are implemented, but Neo4j/FalkorDB is not needed
  yet; the JSON store stays inspectable.
