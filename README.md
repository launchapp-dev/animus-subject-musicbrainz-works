# animus-subject-musicbrainz-works

Animus subject backend for MusicBrainz work search results.

The plugin queries the MusicBrainz work search API, maps work records into Animus subjects, and supports local filtering by status, assignee, labels, and update time.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `MUSICBRAINZ_WORK_QUERY` | MusicBrainz Lucene work query. Defaults to `work:"Bohemian Rhapsody"`. |
| `MUSICBRAINZ_WORK_TYPE` | MusicBrainz work type filter appended to the query, such as `Song`. |
| `MUSICBRAINZ_WORK_LANGUAGE` | ISO 639-3 language filter appended to the query, such as `eng`. |
| `MUSICBRAINZ_WORK_ISWC` | ISWC filter appended to the query. |
| `MUSICBRAINZ_USER_AGENT` | Meaningful MusicBrainz User-Agent with app and contact information. |
| `MUSICBRAINZ_API_URL` | API base URL. Defaults to `https://musicbrainz.org/ws/2`. |
| `MUSICBRAINZ_WORK_LOCAL_QUERY` | Local text query applied after fetch. |
| `MUSICBRAINZ_WORK_LIMIT` | Maximum works to return, 1-100. Defaults to `25`. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-musicbrainz-works
```
