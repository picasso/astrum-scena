# Finding the masters of photos

A photo of the site is cut from its master: a web version of the original, kept in one directory
outside the site. When the site has photos whose masters nobody has pointed out yet, such as those of an
old site, each has to be found among hundreds of files that were renamed, cropped or exported twice.
`astrum-scena photos identify` hands the photos to a separate matching tool, which shows its candidates to
the owner, and carries the owner's decisions into the master registry `data/images/masters.jsonl`. From
then on the image commands find each master by the sha256 of its bytes, whatever its name or folder.

The core knows the contract below, not the tool: any program that keeps it will do.

## What it needs

| Variable                                                        | The directory it names                                           | Needed                                                                                                                     |
| --------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [`IMAGES_MASTERS_ROOT`](reference/env.md#images-masters-root)   | the masters, in any folders and under any names                  | always; `--masters <dir>` may give it instead                                                                              |
| [`IMAGES_IDENTIFY_ROOT`](reference/env.md#images-identify-root) | the matching tool, a package with the script `identify`          | by `photos identify`                                                                                                       |
| [`IMAGES_FALLBACK_ROOT`](reference/env.md#images-fallback-root) | the fallback copies, such as the files of the old site's uploads | when a registry row that is neither `matched` nor `excluded` has a `fallback` path; `--fallback <dir>` may give it instead |

All three are directories of the owner's machine, outside the site, named in its gitignored `.env`; no
absolute path reaches git. `astrum-scena init` writes the script a site calls the command by; a site made
earlier adds it to its `package.json`:

```json
{
	"scripts": {
		"photos:identify": "astrum-scena photos identify"
	}
}
```

## The five decisions

The owner decides on each photo in the tool. The command carries the decision into the photo's row of the
registry, and the next `images build` cuts the photo by that row:

| Decision   | What the owner decided                              | The registry row                                                              | The photo is cut from                                      |
| ---------- | --------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `matched`  | this file is the master                             | `matched`, with the name and the sha256 of the file                           | the file with that sha256 under the masters root           |
| `fallback` | there is no master and will be none, the copy stays | `fallback`, with the path, the name and the sha256 of the copy                | the copy under the fallback root                           |
| `later`    | the master will come, until then the copy stands in | `later`, with the sha256 of the copy at the row's `fallback` path and no name | the copy, as a temporary photo; nothing when there is none |
| `skip`     | the photo gets no master                            | `excluded`, without a name or a sha256                                        | nothing                                                    |
| `open`     | nothing yet                                         | `open`, without a name or a sha256                                            | nothing                                                    |

For a photo without a `legacyId` and without a registry row, `later`, which then has no copy, `skip` and
`open` write no row and change nothing.

The version in the masters root always comes first: the copy is used only for `fallback` and `later`. A
photo the decisions do not name keeps its row as it is. A row written before these statuses carries
another status or none, which means its master is under the masters root.

What a photo without a master means for the site depends on why it has none and on its status. A draft the
registry gives no master (no row, `open`, `excluded` or `later` without a copy) is left out of the release and named.
Any other photo, a draft whose master changed or is gone included, keeps its files of the active release
while they are usable ([below](#a-master-that-changed-or-is-gone)); without them a draft is left out, and for
published photos `images build` stops and lists every one.

## A live site

1. Run the command. The page of the tool stays open until the owner closes it, which may take hours:

    ```sh
    pnpm photos:identify
    ```

2. Read what it prints: the decisions it carried over, how many photos no decision names, and which
   photos still wait. Look at the diff of the registry and the photo records.
3. Cut, check and activate a release as for any album ([deploying an album](infrastructure.md#deploying-an-album)).
   `images build` encodes only the photos whose master changed and takes the rest from the active release.
4. Commit the decisions, the registry, the photo records and the descriptor; a site with a bucket also commits
   `data/images/publication-ledger.jsonl`.

### Temporary photos

A photo decided `later` is published from its fallback copy and is temporary. That mark lives in the
registry alone, never in the photo record: when the master is found, its picture is replaced, while the
address of the photo, its albums and the texts that show it stay as they are.

[`photos pending`](reference/cli.md#photos-pending) lists the photos that still wait, and `photos identify`
and `images build` print the same list:

```sh
pnpm exec astrum-scena photos pending
```

- the temporary photos, each with the `hint` of its decision and the original it `waitsFor`. The note
  `web version ready` means that a `.jpg` of the same path and name is now under the masters root;
- the photos whose master changed or is gone;
- the photos without a picture.

The list only informs, and the command always exits with 0. To replace a temporary photo, run
`pnpm photos:identify`, decide `matched` with the new file, then build and activate a release: only that
photo is encoded.

### A master that changed or is gone

A master is its bytes. Renaming or moving the file changes nothing; saving it again makes another file,
which the registry does not know. Until the owner decides, `images build` keeps the photo as the active
release has it and names it, and the other photos are cut as usual. That needs its former files in
`.cache/images/releases/` or in the site's own media directory, and the `images` settings of the active
release. Without them the build stops when the photo is published and leaves it out when it is a draft.

Either put the former file back, or run `pnpm photos:identify` and decide `matched` with the new one.
A photo with no fallback copy, no local file of the active release and no present master has no picture to
compare, so the command leaves it out of the request and names it. Put one of the three back, or enter the new
master by hand: its name and sha256 in the registry row and, for a photo without a `legacyId`, in `master` and
`sha256` of its record too.

## During a migration

A site that comes from WordPress has photos before it has masters
([migrating a WordPress site](migration.md)):

1. `astrum-scena-migrate-wp photos:list` adds an `open` row to the registry for each photo the decisions
   import, with the path of its copy under the fallback root. It needs the decisions, the corpus and that
   directory but not the import, so it may run before it. It names each photo it lists without a copy, and a
   second run leaves that row as it is: put the file there, delete the row and run `photos:list` again;
2. `pnpm photos:identify`: a photo not imported yet is listed by its `legacyId`;
3. `astrum-scena images build` cuts every photo decided `matched`, `fallback` or `later`, once the photos are imported;
   a `later` photo without a copy is not cut;
4. the checks, the upload and the activation of the release;
5. publish the photos.

A decisions file the tool wrote earlier in another directory goes to `data/images/photo-matches.json`
before the first run.

## The contract with the tool

The command runs this in the directory of `IMAGES_IDENTIFY_ROOT`, on its own terminal and with both paths
absolute:

```sh
pnpm identify --request <file> --result <file>
```

- **Exit code 0**: the decisions are written to `--result`. Undecided photos are fine.
- **Any other code**: the tool has to leave the decisions file as it was; the command changes nothing and fails.

Ctrl+C goes to the tool, which decides what it means; the command waits for its exit code.

### The request

A temporary file outside the site, deleted after the run:

```json
{
	"version": 1,
	"project": "example-site",
	"fallbackRoot": "/path/to/clean-copies",
	"photos": [
		{
			"key": "photo:270",
			"id": "red-hill",
			"title": "Red hill",
			"fileName": "Red-Hill-2.jpg",
			"image": "/path/to/clean-copies/2017/10/Red-Hill-2.jpg",
			"fallback": "2017/10/Red-Hill-2.jpg"
		}
	]
}
```

| Field          | Always | What it holds                                                                                                                                                                                 |
| -------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`      | yes    | `1`                                                                                                                                                                                           |
| `project`      | yes    | the `project` of the decisions the site has, else the `name` of its `package.json`                                                                                                            |
| `fallbackRoot` | no     | the absolute path of the fallback root; there when a photo has `fallback`                                                                                                                     |
| `key`          | yes    | the photo in the decisions: its `legacyId`, else `photo:<id>` with the id of its registry row, else of the photo                                                                              |
| `id`           | yes    | the id of the photo, or its `legacyId` before the import                                                                                                                                      |
| `title`        | no     | its title                                                                                                                                                                                     |
| `fileName`     | no     | the former name of the file, a hint for the search                                                                                                                                            |
| `image`        | yes    | the absolute path of a picture to compare: the fallback copy, else a local file of the active release (without a watermark first, then not AVIF, then the widest), else the master it has now |
| `fallback`     | no     | the path of its copy under `fallbackRoot`                                                                                                                                                     |

A photo without any picture is left out of the request and named.

### The decisions

`data/images/photo-matches.json`, a tracked file of the site. Only the tool writes it; the core reads it
([fields](reference/site-files.md#dataimagesphoto-matchesjson)):

```json
{
	"version": 1,
	"project": "example-site",
	"photos": [
		{
			"key": "photo:270",
			"status": "matched",
			"file": "2009/Hills/Red Hill.jpg",
			"sha256": "<64 hex>",
			"width": 2000,
			"height": 1333,
			"by": "owner",
			"decidedAt": "2026-12-30"
		},
		{
			"key": "photo:271",
			"status": "later",
			"hint": "2004, studio",
			"waitsFor": "2004/Studio/Portrait.psd"
		}
	]
}
```

- `version`, `project` and `photos` are required, as are `key` and `status` of each decision. Keys do not
  repeat, and `project` is the one of the request.
- `file` and `sha256` are required for `matched`, where the path is from the masters root, and for
  `fallback`, where it is from the fallback root. The other three statuses need neither.
- `width`, `height`, `by`, `decidedAt`, `hint` and `waitsFor` are optional, and fields the core does not
  know are allowed.
- A decision on a photo the site no longer has stays in the file. It still changes a registry row with that
  `legacyId`, which outlives its photo; without such a row it changes nothing.

## What the command does not do

- It publishes nothing: the `status` of a photo is the owner's. A published photo decided `skip` is named
  with its file, for the owner to return to draft.
- It commits nothing and never writes the decisions file.
- It edits the registry and, for a photo without a `legacyId`, the `sha256` and `master` of its record;
  every other field and row keeps its bytes.
- It writes nothing unless the whole transfer is valid. When the tool exits with another code than 0, its
  file is broken or of another project, or one file is decided to be the master of two photos where one of
  them has no `legacyId`, the registry and the photo records stay as they were. Valid decisions stay in
  their file, and the next run carries them over.
