# Development history

Vocab Machine has been tracked in git since December 2026. The entries before that are reconstructed from my dated working notes, file dates and the app's own data, so they describe decisions and results rather than individual commits.

## May 2026: First version

**Goal:** a C1 word list is thousands of items long, and not all of them are worth the same effort. I wanted a tool that decides what to learn first and then makes the flashcards for me.

- One HTML page with all logic inline, plus a small Node/Express server that holds the API keys and forwards calls to Claude and ElevenLabs. I started from a Vite template and dropped it: a single file with no build step was easier to change daily.
- Claude scores every item on linguistic features: corpus frequency, how essential it is to understanding a text, register range and risk, how many related forms and set phrases it unlocks, conceptual density, interference from English, and learnability. A weighted formula turns these into one priority score.
- Selected items become Anki cards in three formats (recognition, production and cloze), with example sentences, grammar notes, collocations, register and native-speaker audio.
- By the end of May the list held about 1,000 items.

## Late May 2026: Design studies

- **Coverage map:** a design for a heatmap of 16 topic areas × 5 register bands, to show where vocabulary is thin. The design is complete; building it is deferred.
- **Link with Skrivemaskin:** an analysis of how this app and my writing analyser could feed each other. Skrivemaskin already records how I use words in my own texts in a shared file; closing that loop is the main open integration.

## June 3, 2026: Card quality and cost

- **Measured the cost per card:** about 4 to 4.5 cents with Opus and about 0.8 cents with Sonnet, with 88% of it in generated output. The checking pass moved from Opus to Sonnet, which cut its cost by roughly 80%.
- **Two new features for the hardest parts of Norwegian:** modal particles (*jo, vel, nok, altså, liksom*) and posture/placement verb pairs (*sitte/sette, ligge/legge*). Both are classic learner traps and need the stronger model.
- **Per-item model choice:** every item can be pinned to Opus or Sonnet, and the choice persists.
- **Bug fix:** items with notes attached failed to match their generated cards, and the notes leaked onto the cards. The fix matches on both the sentence and the item, and restores the clean item text.
- **Card design:** five colours for collocations, a clearer register block, and register shown on the front of every card type.

## June 5, 2026: Model routing rebuilt

**Problem:** the score that decides which model writes a card added up every signal. That mixed two different things: how rich a card needs to be and how hard it is to get right. Transparent phrases ended up on the expensive model. For example, *sette i perspektiv* scored 56.5 and went to Opus.

**Decision:** route only on what makes a card hard to generate correctly. That means interference with English, register traps, grammatical function words, modal particles, aspect verbs, and a new opacity rating (transparent, semi-opaque, opaque idiom).

**Result:** the threshold was recalibrated against the real score distribution. The Opus share fell from 21.3% to 12.3% (256 items moved down to Sonnet, 4 moved up), and the estimated cost of carding the whole list fell from about $116 to about $33.

**Also:**
- Generated cards and audio are cached, so re-exporting skips generation, checking and text-to-speech.
- The long exclusion list for word suggestions moved into the cached part of the prompt.
- Declined on purpose: making cards shorter for low-priority words. It would save more, but at a cost in quality.

## June 6 to 7, 2026: Security fix

The local server was listening on every network interface, with an open endpoint that forwarded requests using my API key. Anyone on the same network, or any website I visited, could have used it.

**Fix:** the server listens on this computer only, and the API endpoints reject requests from other websites.

## June 7, 2026: Tests and reliability

- **28 regression tests** (`test.cjs`) that pull the real functions out of the page, covering scoring, routing, the stemmer and duplicate detection. A self-check also runs on every page load and shows a red banner if a core rule breaks.
- **Exact cost tracking:** an estimate before each export and the real figure after it.
- **Structured output without prefill:** newer models reject a pre-filled assistant reply. The fix was a strict output contract in the prompt, a fallback parser, a capped retry, and batches that fail on their own without stopping the export.

## June 7 to 10, 2026: Duplicate detection and phrase checking

- **Duplicates:** I rebuilt detection with a Norwegian Snowball stemmer and a combined similarity measure (shared stems, character trigrams and edit distance). It catches inflections, word-order changes and phrases contained in longer ones. Duplicates show as colour-banded clusters, and a pair dismissed once stays dismissed.
- **Phrase authenticity:** AI suggestions had included phrases that sound plausible but aren't idiomatic Norwegian. A checking pass now audits every multi-word phrase on the strongest model. The checker has to be stronger than the model that made the mistakes. In the active list, 194 flags came down to 84 genuine problems. In the archive, 2,580 phrases came down to 23, and I reviewed every verdict myself.
- **Cloze audio:** choose between the target word or the whole sentence.

## Mid June 2026: In daily use

- About 3,450 items scored, most of them carded and moved to the archive.
- Some 2,400 items were added in June alone.
- New items keep coming in (424 in August).

## December 2026: Clean-up and tracking

- **Dec 7:** moved the last key out of the page and into the server's environment file. Put the project under git and wrote the README.
- **Dec 9:** a scare with data that seemed to be lost, because browser storage is tied to one browser and one address. Now every change is also written to a private, git-tracked data folder. An empty browser can no longer overwrite a full copy; instead the app offers to load the saved one.
