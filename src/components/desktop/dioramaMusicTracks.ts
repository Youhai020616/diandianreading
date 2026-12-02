export type DioramaMusicTrackId = "music1" | "music2" | "music3" | "music4" | "music5";

export interface DioramaMusicTrackInfo {
  id: DioramaMusicTrackId;
  title: string;
  artist: string;
  audioPath: string;
  pauseTex: string;
  playTex: string;
}

export const DIORAMA_MUSIC_TRACKS: ReadonlyArray<DioramaMusicTrackInfo> = [
  {
    id: "music1",
    title: "Autumn Leaves - Guitar Version",
    artist: "Manuel Granada",
    audioPath: "laptopDisp/audio/AutumnLeavesCover.mp3",
    pauseTex: "laptopDisp/AutumnPaus.jpg",
    playTex: "laptopDisp/AutumnPlay.jpg",
  },
  {
    id: "music2",
    title: "Christmas Lights",
    artist: "Zach Seabaugh",
    audioPath: "laptopDisp/audio/ChristmasLights.mp3",
    pauseTex: "laptopDisp/christmasLightPaus.jpg",
    playTex: "laptopDisp/christmasLightPlay.jpg",
  },
  {
    id: "music3",
    title: "Clarity - Remix",
    artist: "Zedd",
    audioPath: "laptopDisp/audio/Clarity.mp3",
    pauseTex: "laptopDisp/clarityPaus.jpg",
    playTex: "laptopDisp/clarityPlay.jpg",
  },
  {
    id: "music4",
    title: "Come and Get Your Love",
    artist: "Redbone",
    audioPath: "laptopDisp/audio/ComeAndGetYourLove.mp3",
    pauseTex: "laptopDisp/comeAndGetYourLovePause.jpg",
    playTex: "laptopDisp/comeAndGetYourLovePlay.jpg",
  },
  {
    id: "music5",
    title: "Sunflower",
    artist: "Post Malone",
    audioPath: "laptopDisp/audio/Sunflower.mp3",
    pauseTex: "laptopDisp/sunflowerPaus.jpg",
    playTex: "laptopDisp/sunflowerPlay.jpg",
  },
];
