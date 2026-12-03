import { describe, expect, it } from "vitest";
import { NeteaseMusicClient } from "../electron/music/neteaseClient";

function makeJsonRes(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    headers: {
      get: () => null,
      getSetCookie: () => [],
    },
  };
}

describe("NeteaseMusicClient.getRecommendedSongs", () => {
  it("loads personalized daily songs when authenticated cookie is provided", async () => {
    const calledUrls: string[] = [];
    const client = new NeteaseMusicClient(async (url) => {
      calledUrls.push(url);
      if (url.includes("/weapi/v3/discovery/recommend/songs")) {
        return makeJsonRes({
          code: 200,
          data: {
            dailySongs: [
              {
                id: 101,
                name: "晴天",
                ar: [{ name: "周杰伦" }],
                al: { name: "叶惠美", picUrl: "http://p1.music.126.net/sunny.jpg" },
                dt: 269000,
                fee: 8,
              },
            ],
          },
        });
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    const result = await client.getRecommendedSongs("MUSIC_U=mock-session; __csrf=abc");
    expect(calledUrls[0]).toContain("/weapi/v3/discovery/recommend/songs");
    expect(result.id).toBe("__netease_daily_recommend__");
    expect(result.name).toBe("每日推荐");
    expect(result.isPersonalized).toBe(true);
    expect(result.tracks).toHaveLength(1);
    expect(result.tracks[0]?.title).toBe("晴天");
    expect(result.tracks[0]?.coverUrl).toBe("https://p1.music.126.net/sunny.jpg");
  });

  it("falls back to public personalized newsongs when logged out", async () => {
    const calledUrls: string[] = [];
    const client = new NeteaseMusicClient(async (url) => {
      calledUrls.push(url);
      if (url.includes("/weapi/personalized/newsong")) {
        return makeJsonRes({
          code: 200,
          result: [
            {
              picUrl: "http://p1.music.126.net/new.jpg",
              song: {
                id: 202,
                name: "心动一半",
                artists: [{ name: "Gareth.T" }],
                album: { name: "Single" },
                duration: 233000,
                fee: 8,
              },
            },
          ],
        });
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    const result = await client.getRecommendedSongs("");
    expect(calledUrls[0]).toContain("/weapi/personalized/newsong");
    expect(result.name).toBe("推荐音乐");
    expect(result.isPersonalized).toBe(false);
    expect(result.tracks).toHaveLength(1);
    expect(result.tracks[0]?.coverUrl).toBe("https://p1.music.126.net/new.jpg");
  });

  it("falls back cleanly to hot chart playlist when both recommend endpoints fail", async () => {
    const client = new NeteaseMusicClient(async (url) => {
      if (url.includes("/weapi/personalized/newsong")) {
        return makeJsonRes({ code: 500, result: [] });
      }
      if (url.includes("/weapi/v6/playlist/detail")) {
        return makeJsonRes({
          code: 200,
          playlist: {
            id: 3778678,
            name: "热歌榜",
            trackCount: 1,
            tracks: [
              {
                id: 303,
                name: "起风了",
                ar: [{ name: "买辣椒也用券" }],
                al: { name: "起风了", picUrl: "https://p1.music.126.net/wind.jpg" },
                dt: 311000,
              },
            ],
          },
        });
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    const result = await client.getRecommendedSongs("");
    expect(result.name).toBe("热歌推荐");
    expect(result.isPersonalized).toBe(false);
    expect(result.tracks[0]?.title).toBe("起风了");
  });
});
