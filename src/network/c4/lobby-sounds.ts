const LOGIN_SCREEN_MUSIC = "assets/music/INTRO.ogg"; // C4 SetState 0x1042e1d0 tries S28_F for login/create, missing from retail.

export function getLobbySounds(): [string, string] { return [LOGIN_SCREEN_MUSIC, LOGIN_SCREEN_MUSIC]; }
