# Kickoff prompt — paste into the new Claude Code session

Fill in every `[BRACKET]`, delete lines that don't apply (e.g. the 3D
section if there's no model), then paste everything below the line as your
first message. `CLAUDE.md` loads on its own and covers process, tooling,
and machine quirks, so this prompt only needs what's specific to the new
company.

---

Build a website for Maelstrom Robotics from scratch in this folder — a
standalone project. Follow `CLAUDE.md` and `CLAUDEwebdesign.md` in this
folder exactly; they carry over my preferences and rules from a previous
build.

**What [COMPANY] is:** A newly formed student robotics team in the bay area competing in the MATE ROV competition. We come from an FRC background and want to get into underwater robotics. CAD attached
**Step 0 — read the rules and gather source material before designing.**
- Read `CLAUDEwebdesign.md` in full.
-
- Assets I'm providing in `./assets`: logo, CAD models  Inspect each and tell me what you found before building around it.
- Brand colors: [e.g. "navy and white" / "use the logo" / "you choose"].

Then interview me — up to 8 questions on whatever the files don't answer.
All site content comes from the files and my answers; never invent anything.

**Design reference:** https://www.pagani.com/huayra/. and https://www.denofwolves.com/en Adapt, don't copy.

**Hero:** Make sure there is some kind of motion or animation in the hero, perhaps an underwater scenery with a 3d model of the float/ROV in it, or any other creative, flashy, non plain hero. . Must be alive within the first second
and react to the cursor (touch equivalents on mobile).

**3D :** my model is Assets/float (and assets/ROV). Export/optimize per
`CLAUDE.md` §9. I want: interactive showpiece / exploded view / small
viewport, whatever looks best

**Motion level:** lots of crafted interactive + ambient
motion, one focal animation per screen / more restrained / I recommend

**Keep the page condensed** so it doesn't take long to scroll.

After Step 0 and the interview, show me the plan (palette, type, section
map, full animation list, hero approach[, 3D approach]) and wait for my
approval before building. `git init` immediately; commit after every working
feature. Finish with the real review pass from `CLAUDE.md` §8 and report what
you checked.
