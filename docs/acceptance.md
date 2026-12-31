# Acceptance checklist

What must work in NerdGram, from the point of view of the person using it. Each row is a browser test.

[Back to the documentation index](README.md)

## Contents

- [How it works](#how-it-works)
- [Which tests run](#which-tests-run)
- [Run the tests](#run-the-tests)
- [Add a row](#add-a-row)
- [Library](#library)
- [Editor](#editor)
- [Exports and Present](#exports-and-present)
- [Data, automation, and checks](#data-automation-and-checks)
- [Tools](#tools)
- [Pages and settings](#pages-and-settings)
- [See also](#see-also)

## How it works

Each test in `e2e/tests/` opens NerdGram in Chromium and clicks and types as a person does. It starts its own NerdGram, on a loopback port, with an empty temporary data folder and made-up data. Nothing is shared, so tests run side by side and in any order.

A test also fails when the page has a script error, a console error or warning, a browser dialog in place of NerdGram's own, a server error, or a request to another host.

`node scripts/check-acceptance.mjs` fails when a row has no test, a test has no row, the two disagree on the quick set, or a test is switched off.

## Which tests run

`scripts/browser-scope.mjs` reads the files a pull request changes and chooses a set. CI runs it in the **browser acceptance** job, and the required **verify** check needs the result.

| What the pull request changes | Browser tests |
| --- | --- |
| Only guides or GitHub settings | None |
| Ordinary app code | The quick set: the rows marked **Yes** under **Quick** |
| Security, how files are stored, packages, code that many files share, or the tests themselves | The full set |
| A path the script does not know | The full set |
| A release | The full set, because a release changes `package.json` |

The label **full browser tests** on a pull request runs the full set, whatever changed. Adding it starts the full set at once, as a separate check named **chromium (full)**. Later pushes to that pull request run the full set in CI. A push to `main` runs no browser tests.

## Run the tests

From the project folder, after `npm ci` in the root, `client/`, and `server/`:

```bash
npm ci --prefix e2e
(cd e2e && npx playwright install chromium)
npm run build
npm test --prefix e2e
```

`npm run test:quick --prefix e2e` runs the quick set. The tests use the built app, so build again after a change. They use ports from 8840 up, one for each test that runs at the same time, and leave a NerdGram on 8787 alone.

One row:

```bash
npm test --prefix e2e -- -g "L4 "
```

## Add a row

1. Add the row to its table here, with the next free number.
2. Add a test in the matching file in `e2e/tests/`. Its title starts with the row's ID.
3. For a feature that most people use every day, write **Yes** under **Quick** and give the test the tag `@quick`. Keep the quick set small.

Take what the test looks for from the page, by its name or label, as a person would find it.

## Library

| ID | What must work | Quick |
| --- | --- | --- |
| L1 | The dashboard lists a folder that was just made, and opens it. | Yes |
| L2 | Pasted Mermaid code becomes a diagram file and opens in the editor. | Yes |
| L3 | A diagram can be renamed, duplicated, and moved to a folder from its menu. | |
| L4 | A deleted diagram goes to Trash and can be restored. | Yes |
| L5 | Undo brings back what was just deleted. | |
| L6 | Search finds a diagram by the text inside it. | |
| L7 | An imported file never replaces one with the same name unless you choose it. | |
| L8 | A bookmarked diagram is in Bookmarks, and an opened one is in Recent. | |
| L9 | A diagram dragged onto a folder moves there. | |
| L10 | Several selected items move to Trash together. | |
| L11 | A template becomes a new diagram in the library. | |

## Editor

| ID | What must work | Quick |
| --- | --- | --- |
| E1 | What you type is drawn, saved to disk, and still there after a reload. | Yes |
| E2 | A mistake in the code is listed as a problem, and the last good drawing stays. | |
| E3 | A file changed by another program is not overwritten until you choose. | |
| E4 | A second window opens the diagram read-only, and Who's editing lists it. | |
| E5 | The open file can be renamed from its header without losing an edit. | |
| E6 | A named baseline can be restored after the diagram changes. | |
| E7 | A theme picked in the toolbar is written to the file and redraws the diagram. | |
| E8 | A linked node opens the other diagram. | |
| E9 | Trace path lists each hop along the drawn links. | Yes |

## Exports and Present

| ID | What must work | Quick |
| --- | --- | --- |
| O1 | The SVG export holds the diagram's words. | Yes |
| O2 | The PNG and PDF exports are real pictures and documents. | |
| O3 | A shared HTML file shows the diagram without NerdGram. | |
| O4 | Present shows the diagram on its own, and Exit returns to the editor. | Yes |
| O5 | A linked node drills into its diagram while presenting. | |

## Data, automation, and checks

| ID | What must work | Quick |
| --- | --- | --- |
| D1 | A pasted links table becomes a diagram. | Yes |
| D2 | Trace path walks the pasted routing tables. | |
| D3 | Another app, such as NerdPoll, sends a network with a token, and a second send updates the diagram. | Yes |
| D4 | A token is shown once, a read token cannot write, and a revoked one stops working. | |
| D5 | A pasted configuration is drawn as a map and is not saved. | |
| D6 | Diagram health lists a broken diagram and opens it. | |

## Tools

| ID | What must work | Quick |
| --- | --- | --- |
| T1 | A cable run typed into the schedule is saved, and can be traced. | Yes |
| T2 | A circuit typed into the inventory is saved and counted. | |
| T3 | A device added to a rack is drawn in the elevation. | |
| T4 | A subnet typed into an IP plan is saved, and an overlap is asked about first. | |
| T5 | A change runbook keeps its record and its steps. | |
| T6 | Impact view shows what depends on a rack device. | |
| T7 | A site package is built from the library, and shows a linked document's latest version. | |
| T8 | An exported site package opens without NerdGram, and holds only the site's rows. | |
| T9 | A changed circuit ID or VLAN reaches the cable maps and racks that use it. | |
| T10 | A site package links its own documents, and their checks then run. | |
| T11 | A change is run step by step, with its times, and a failed step offers rollback. | |
| T12 | Impact view takes several things as one outage and drafts a change runbook. | |
| T13 | A free port is found and reserved, and a device is placed in a gap that fits. | |
| T14 | An edit made just as a save finishes stays in the editor. | |
| T15 | The ports recorded on a device are drawn in the elevation by status. | |

## Pages and settings

| ID | What must work | Quick |
| --- | --- | --- |
| P1 | Every page opens without an error. | Yes |
| P2 | Every page fits a phone without sideways scrolling. | |
| P3 | The sidebar opens each tool. | |
| P4 | A dark appearance applies at once and is kept after a reload. | |
| P5 | The Commands window finds a diagram and opens it. | |
| P6 | The Docs button on every page opens a guide that exists. | |
| P7 | The syntax reference shows a topic with no internet connection. | |
| P8 | Expand all opens every settings card. | |
| P9 | An unfinished Git sync setup is named in the sidebar, and its link opens the card that finishes it. | |
| P10 | The Git sync card where a repository is chosen has a guide for sharing one with a teammate, and it fits a phone. | |
| P11 | Git sync sign-in works in the browser for a container published on `127.0.0.1`. | |
| P12 | Without that setting, Settings says how to allow Git sync sign-in, and it fits a phone. | |
| P13 | While Git sync is on and NerdGram listens on a network address, the sidebar card is highlighted, and its link opens the notice in Settings. | |
| P14 | NerdGram starts on the port saved in Settings, and saving another one links to the new address. | |
| P15 | In Docker, the address and port are information only, with the lines to change them, and they fit a phone. | |
| P16 | Settings has four groups, and the links along the top open a card in each of them. | |
| P17 | The HTTPS card asks how to set it up and shows the steps of one choice at a time, with the restart help closed below, and it fits a phone. | |
| P18 | In Docker, a browser that may not change HTTPS gets the same choices with the steps for the host. | |
| P19 | Settings opened from a link to a card lets you move on to another card, and the same link still works again. | |
| P20 | The trusted servers card adds and removes a certificate in the browser for a container published on `127.0.0.1`. | |
| P21 | Without that setting, the trusted servers card gives the commands to add and to remove each certificate, and it fits a phone. | |
| P22 | In Docker published on `127.0.0.1`, a certificate is made, renewed, and turned off in the browser, and the card says how to move to a network address. | |
| P23 | On its own network address without Docker, the NerdGram computer can change HTTPS and trusted servers, and tokens stay closed. | |
| P24 | The bar at the bottom of the sidebar opens Storage, which shows the disk and each document type, and it fits a phone. | |
| P25 | Storage thins out old history after asking, and keeps the named version and the newest ones. | |

## See also

- [Developing](developing.md)
- [Features](features.md)
