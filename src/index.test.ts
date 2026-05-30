import { describe, expect, it } from "vitest";
import {
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseWorkSubjectId,
  primaryContributor,
  priorityFromRecord,
  queryWithConfiguredFilters,
  relationArtists,
  statusFromRecord,
  subjectFromRecord,
  tagNames,
  titleFromRecord,
  workId,
  workSubjectId,
} from "./index";

const config = {
  apiUrl: "https://musicbrainz.org/ws/2",
  query: 'work:"Bohemian Rhapsody"',
  userAgent: "animus-test/0.1 (mailto:opensource@launchapp.dev)",
  limit: 25,
};

const work = {
  id: "41c94a08-a551-3c86-bb17-d9a52e3a618b",
  title: "Bohemian Rhapsody",
  type: "Song",
  score: 100,
  disambiguation: "",
  languages: ["eng"],
  iswcs: ["T-010.154.505-4"],
  aliases: [{ name: "Bo Rhap", type: "Search hint" }],
  tags: [{ name: "rock", count: 1 }],
  genres: [{ id: "0e3fc579-2d24-4f20-9dae-736e1ec78798", name: "rock", count: 1 }],
  rating: { value: 5, "votes-count": 1 },
  relations: [
    { type: "composer", artist: { id: "7c376808-9702-4d2f-b1f7-05320b3fe791", name: "Freddie Mercury" } },
    { type: "lyricist", artist: { id: "7c376808-9702-4d2f-b1f7-05320b3fe791", name: "Freddie Mercury" } },
  ],
};

describe("MusicBrainz work helpers", () => {
  it("builds ids", () => {
    expect(workSubjectId(work.id)).toBe("musicbrainz.work:41c94a08-a551-3c86-bb17-d9a52e3a618b");
    expect(parseWorkSubjectId("musicbrainz.work:41c94a08-a551-3c86-bb17-d9a52e3a618b")).toBe(work.id);
    expect(() => parseWorkSubjectId("musicbrainz.work:not-a-mbid")).toThrow(/expected id/);
  });

  it("maps works to subjects", () => {
    const subject = subjectFromRecord(config, work, "2026-05-30T07:00:00Z");
    expect(subject.id).toBe("musicbrainz.work:41c94a08-a551-3c86-bb17-d9a52e3a618b");
    expect(subject.kind).toBe("musicbrainz.work");
    expect(subject.title).toBe("Bohemian Rhapsody - Freddie Mercury");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("song");
    expect(subject.assignee).toBe("Freddie Mercury");
    expect(subject.priority).toBe(3);
    expect(subject.url).toBe("https://musicbrainz.org/work/41c94a08-a551-3c86-bb17-d9a52e3a618b");
    expect(subject.custom?.composers).toEqual(["Freddie Mercury"]);
  });

  it("extracts work fields", () => {
    expect(workId(work)).toBe(work.id);
    expect(titleFromRecord(work)).toBe("Bohemian Rhapsody - Freddie Mercury");
    expect(primaryContributor(work)).toBe("Freddie Mercury");
    expect(relationArtists(work, "lyricist")).toEqual(["Freddie Mercury"]);
    expect(tagNames(work.genres)).toEqual(["rock"]);
    expect(nativeStatus({ ...work, type: "Composition" })).toBe("composition");
    expect(statusFromRecord({ ...work, score: 57 })).toBe("in-progress");
    expect(priorityFromRecord({ ...work, score: 57 })).toBe(2);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(work)).toEqual(["musicbrainz", "work", "song", "type:Song", "language:eng", "iswc:T-010.154.505-4", "genre:rock", "score:100"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "Freddie" }, work)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, work)).toBe(false);
    expect(matchesFilters(config, work, { labels_all: ["musicbrainz", "work"] })).toBe(true);
  });

  it("normalizes query filters", () => {
    expect(queryWithConfiguredFilters({ ...config, type: "Song", language: "eng", iswc: "T-010.154.505-4" })).toBe(
      'work:"Bohemian Rhapsody" AND type:Song AND lang:eng AND iswc:T-010.154.505-4',
    );
  });
});
