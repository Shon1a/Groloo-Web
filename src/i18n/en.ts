/* English is the offline fallback dictionary — every key the UI can request
 * resolves here if the active language file (loaded from the translations CDN)
 * is missing that key.
 *
 * EN_BASE is the full 481-key canonical table auto-extracted from the vanilla
 * assets/js/i18n.js (so keys align with the external groloo-translations repo).
 * SEED below carries the React app's additional/renamed keys and overrides base
 * where the wording was refined. Exported EN = { ...EN_BASE, ...SEED }. */
import { EN_BASE } from './en-base';

const SEED: Record<string, string> = {
  // primary nav (top strip + rail + drawer)
  'nav.home': 'Home',
  'nav.tv': 'TV',
  // The TV build's top menu bar labels the /tv page "Series" (its own key so the desktop
  // rail can keep saying "TV" untouched).
  'nav.series': 'Series',
  // TV home spotlight row heading.
  'tv.featured': 'Featured',
  // Prime page: the hint shown on a rested title that has a trailer (hold OK to play it).
  'pv.holdForTrailer': 'Hold select for trailer',
  'nav.tv_shows': 'TV Shows',
  'nav.movies': 'Movies',
  'nav.new_popular': 'New & Popular',
  'nav.my_list': 'My List',
  'nav.search': 'Search',
  'nav.anime': 'Anime',
  // Plural: it labels the rail item for /categories, which lists many. It read
  // "Category" among Movies/Anime/Settings, and was the only key in this group that
  // diverged from en-base — every sibling above restates it. Not a width workaround
  // either: the open rail leaves ~156px for the label and "My Space" already ships.
  'nav.categories': 'Categories',

  // Categories hub page
  'cathub.title': 'Browse by category',
  'cathub.sub': 'Jump straight into a collection, a genre, or a streaming service.',
  'cathub.collections': 'Collections',
  'cathub.genres': 'Genres',
  'cathub.networks': 'Networks',
  'nav.addons': 'Addons',
  'nav.settings': 'Settings',
  'nav.admin': 'Admin',
  'myspace.title': 'My Space',

  // ui chrome
  'ui.featured_title': 'Featured title',
  'ui.featured_titles': 'Featured titles',
  'ui.scroll_left': 'Scroll left',
  'ui.scroll_right': 'Scroll right',
  'ui.show': 'Show',

  // cards / rails
  'poster.view_details': 'view details',
  'type.movie': 'Movie',
  'type.series': 'Series',
  'cat.see_all': 'see all',
  'cat.browse_titles': 'browse titles',
  'cat.back': 'Back',
  'continue.remove': 'Remove from Continue Watching',

  // home row titles
  'sec.trending_movies': 'Trending Movies',
  'sec.trending_shows': 'Trending Shows',
  'sec.top_movies': 'Top Rated Movies',
  'sec.top_shows': 'Top Rated Shows',
  'sec.trending_anime': 'Trending Anime',
  'sec.top_anime': 'Top Rated Anime',
  'sec.netflix': 'Netflix',
  'sec.disney': 'Disney+',
  'sec.prime': 'Prime Video',
  'sec.apple': 'Apple TV+',
  'sec.max': 'HBO Max',
  'sec.paramount': 'Paramount+',
  'sec.crunchyroll': 'Crunchyroll',
  'sec.studios': 'Studios',
  // "& Series" is load-bearing: Home renders <UpcomingMarquee movies={…} series={…} />
  // and /api/home returns upcoming.movie AND upcoming.series, so the rail is both.
  // en-base and ka.json ("მომავალი ფილმები და სერიალები") both say movies and series;
  // this override kept the title-case refinement but dropped half the heading.
  'sec.upcoming_movies': 'Upcoming Movies & Series',

  // hero actions
  'hero.play': 'MORE',
  'hero.plot_fallback': '',

  // footer
  'footer.disclaimer':
    'GROLOO hosts no video files and stores no media on its servers. The catalog shows descriptive metadata only; any playable sources come from third-party add-ons you install, and your browser connects to them directly.',
  'footer.terms_link': 'Terms & Conditions',
  'footer.legal_link': 'DMCA / Takedown Policy',

  // legal page — the attributions pointer and the "where do I delete my account"
  // answer that legal.privacy_body has always implied without ever naming a route
  'legal.privacy_delete': 'To delete your account, open Settings → Account & legal and choose “Delete account”. Deletion is immediate and permanent: it removes your profile, your saved list, your watch history and positions, and your installed add-on collection from our servers.',
  /* Overrides EN_BASE only in its last clause: the privacy notice used to send people
   * exercising a data-protection right to takedown@ — the COPYRIGHT address. That is the
   * defect this whole pass exists to close, and it was the worst instance of it, because
   * it is the sentence a regulator reads. Everything before "You can delete your account"
   * is verbatim from EN_BASE; keep it that way, and re-copy it if EN_BASE ever changes. */
  'legal.privacy_body': 'GROLOO does not log your IP address or keep server-side request logs. The only data stored against your account is what the service needs to run and sync across your devices — your email, an encrypted password (or your Google sign-in identifier), your watchlist, continue-watching positions, and your installed add-ons — including each one’s install link, which is what lets the same add-ons work on every device you sign in to. We show no ads and run no third-party trackers, and we never sell or share your personal data. A single first-party cookie keeps you signed in. To display catalog metadata we send the title or search term you request to our metadata provider (TMDB) — never your identity. Your installed add-ons are contacted directly by your browser, not by our servers, so we never see what you stream. You can delete your account at any time to remove your data, or contact privacy@groloo.com to exercise any privacy right.',

  /* Overrides EN_BASE's "Send takedown notices and legal enquiries to:", which was one
   * line above one address and quietly made the copyright inbox the privacy inbox too.
   * Naming the two separately is the whole point — the deadlines differ by weeks. The
   * addresses themselves live in Legal.tsx rather than here: they must match what is
   * registered with the Copyright Office, and a translator editing a language file must
   * not be able to change where a legal notice is delivered. */
  'legal.contact_body': 'For copyright and DMCA takedown notices, write to our designated agent:',
  'legal.contact_privacy': 'For privacy and data-protection requests — including access, correction and deletion — write to:',
  'legal.attrib_head': 'Attributions & licences',
  'legal.attrib_body': 'Catalog metadata, artwork, and streaming-availability data are supplied by third parties whose terms require us to credit them, and part of the app is open-source software carried under its own licence.',
  'legal.attrib_link': 'Attributions & licences',

  // attributions screen — the notices themselves are hard-coded English in
  // Attributions.tsx (TMDB requires their sentence verbatim, and a licence is only
  // reproduced if it is reproduced); only this framing prose is translatable
  'attrib.title': 'Attributions & Licences',
  'attrib.updated': 'Last updated: July 2026',
  'attrib.intro': 'GROLOO is assembled from data and code published by other people. The notices boxed below are the conditions we display them under, and are reproduced in English exactly as worded — they are not translated, because a reworded notice is no longer the notice.',
  'attrib.tmdb_head': 'Catalog metadata & artwork — TMDB',
  'attrib.tmdb_body': 'Titles, synopses, cast and crew, ratings, posters, and backdrops come from The Movie Database. TMDB does not operate GROLOO, has no involvement in which add-ons you install, and has no connection to anything those add-ons make available.',
  'attrib.jw_head': 'Streaming availability — JustWatch',
  'attrib.jw_body': 'The “watch on” services listed against a title come from TMDB’s watch-provider data, which is sourced from JustWatch. Availability is per-country and changes without notice; GROLOO neither verifies nor resells any subscription, and links out to the service itself.',
  'attrib.skip_head': 'Skip intro & credits markers',
  'attrib.skip_body': 'Where an episode’s intro, recap and credits are comes from community databases, checked against the length of the file you are playing: SkipDB, TheIntroDB, IntroDB and AniSkip, with OpenSubtitles subtitles as a last resort for the credits.',
  'attrib.heart_head': 'Groloo Heart — MIT licence',
  'attrib.heart_body': 'The catalog and library engine that runs inside your browser is Groloo Heart, released under the MIT licence. Its full notice is reproduced below.',
  'attrib.addons_head': 'Add-ons',
  'attrib.addons_body': 'Community add-ons are written, published, and licensed by their own authors. They are neither developed nor endorsed by GROLOO, and each one carries whatever licence and terms its author chose — see the add-on itself for those.',

  // detail modal
  'modal.watch': 'WATCH',
  'modal.watch_authed': 'WATCH',
  'modal.resume': 'RESUME',
  'modal.close_aria': 'Close details',
  // Share control. Two labels for one button because it reports its own result: the icon
  // swaps to a tick and the accessible name has to change with it, or a screen reader
  // announces "Copy link" for a button that has already copied.
  'modal.copy_link': 'Copy link',
  'modal.link_copied': 'Link copied',
  'modal.unmute': 'Unmute trailer',
  'modal.mute': 'Mute trailer',
  'modal.loading_synopsis': 'Loading synopsis…',
  'modal.no_synopsis': 'No synopsis available.',
  'modal.episodes': 'EPISODES',
  'modal.streams': 'SOURCES',
  'modal.cast_credits': 'CASTS & CREDITS',
  'modal.show_all': 'SHOW ALL',
  'modal.show_less': 'SHOW LESS',
  'modal.director': 'Director',
  'modal.creator': 'Creator',
  'modal.as': 'as {name}',
  'modal.you_may_like': 'You may like',
  'modal.pick_episode': 'Pick an episode to see sources.',
  // The add-on fan-out, which is a different wait from the synopsis and used to borrow
  // that string. Two of them because the fan-out reports in instalments now: nothing on
  // screen yet, versus some sources listed and slower add-ons still answering.
  'modal.searching_sources': 'Searching add-ons for sources…',
  'modal.more_sources': 'Still searching for more sources…',
  // Source kinds that don't behave like an ordinary file — see `sourceNote` in DetailModal.
  'modal.source_needs_server': 'Torrent · needs the local streaming server',
  'modal.source_opens_out': 'Opens outside the app',
  'modal.no_streams': 'No sources yet — install a streaming add-on to play.',
  // {codec} is a codec name ("Dolby Digital Plus", "DTS") — no browser can decode these.
  'modal.no_audio_codec': 'No sound in this browser · {codec} audio',
  // The wanted language is in the file but on a track this browser can't select.
  'modal.plays_instead': '{want} is a secondary track — plays {primary} here',
  'modal.secondary_track': '{want} is a secondary track — the default one plays here',
  'player.silent': 'This source is playing without sound — its audio track uses a codec no browser can decode (Dolby or DTS). Pick another source.',
  'modal.signin_addon': 'Sign in to install your add-on.',
  'modal.tab_streaming': 'Streaming Services',
  'modal.tab_addons': 'Addon Sources',
  'modal.watch_on': 'Watch on {name}',
  'modal.no_providers': 'No streaming services listed for this title.',
  // A COUNT, not an ordinal — DetailModal renders it as "1 Season · 10 Episodes" when
  // meta.seasons === 1, pairing with 'modal.seasons_count' ("{n} Seasons"). Do not
  // "align" it with 'modal.season' below: that one IS an ordinal, for the season tabs.
  // ka.json has this right ("1 სეზონი" = 1 season), so English was the odd one out.
  'modal.season_one': '1 Season',
  'modal.season': 'Season {n}',
  'modal.seasons_count': '{n} Seasons',
  'modal.episodes_count': '{n} Episodes',
  'modal.episode_n': 'Episode {n}',
  'modal.episodes_unavailable': 'Episodes unavailable.',
  // The TV episode deck's one-line answer to "how much of this is left?". {time} is already
  // formatted ("27m", "1h 22m") — the unit is not a separate key because languages that put it
  // elsewhere in the sentence need to move the whole placeholder anyway.
  'modal.ep_left': '{time} left',
  'modal.ep_watched': 'Watched',
  'modal.trailer_title': 'Trailer: {title}',
  // TV title screen: the Play button, the trailer box and the row at the foot of the column.
  'tv.play': 'Play',
  'tv.resume': 'Resume',
  'tv.official_trailer': 'Official Trailer',
  'tv.watch_trailer': 'Watch the trailer: {title}',
  // The tab beside a TV card's callouts before its preview plays; {n} is the digit counting 3, 2, 1.
  'tv.trailer_soon': 'Trailer starts in {n}',
  // The red-button guide beside a playing billboard trailer; {key} is drawn as the remote's red key.
  'tv.sound_hint_kicker': 'Trailer sound',
  'tv.sound_hint_title': 'Press {key} for sound',
  'tv.sound_hint_sub': 'Press it again to mute',
  'tv.sound_hint_on': 'Sound on',
  'tv.sound_hint_off': 'Sound off',
  'tv.red_button': 'the red button',
  'tv.more_like_this': 'More Like This',
  // The title screen's menu and its pages (Netflix's "Episodes & More" layout).
  'tv.episodes_more': 'Episodes & More',
  'tv.trailers_more': 'Trailers & More',
  'tv.sources': 'Sources',
  'tv.video_one': '1 video',
  'tv.videos_count': '{n} videos',
  // The facts line's first item: the public score as a percentage, Netflix's "98% Match".
  'tv.match': '{n}% Match',
  'tv.titles_count': '{n} titles',
  // The credit lines under the synopsis: "Cast: …", "Creators: …" (one creator uses modal.creator).
  'tv.cast': 'Cast',
  'tv.creators': 'Creators',
  'mylist.add': 'Add to My List',
  'mylist.remove': 'Remove from My List',

  // video player
  'player.preparing': 'Preparing stream…',
  'player.close': 'Close player',
  'ctl.play_a': 'Play or pause',
  'ctl.back_a': 'Back 10 seconds',
  'ctl.fwd_a': 'Forward 10 seconds',
  'ctl.mute_a': 'Mute',
  'ctl.vol_a': 'Volume',
  'ctl.subs_a': 'Toggle subtitles',
  'ctl.audio_a': 'Audio track',
  'ctl.settings_a': 'Playback settings',
  // The icon row over the scrubber. Icon-only buttons, so these are their accessible names.
  'ctl.next_a': 'Next episode',
  'ctl.subtitles_a': 'Subtitles',
  // The pop-up boxes over the icon row: their headings, and the values the ⋯ box shows beside
  // each of its sections.
  'menu.audio': 'Audio',
  'menu.audio_tracks': 'Audio tracks',
  'menu.sources': 'Sources',
  'menu.settings': 'Settings',
  'menu.on': 'On',
  'menu.audio_default': 'Default',
  'menu.source_server': 'Needs the streaming server',
  // The chapter named under the elapsed time, when IntroDB has marked the episode.
  'player.ch_intro': 'Intro',
  'player.ch_credits': 'Credits',
  'player.ch_recap': 'Recap',
  'player.ch_preview': 'Preview',
  // The skip button over a "previously on…" recap, beside Skip Intro.
  'player.skip_recap': 'Skip Recap',
  // Beside Next Episode once a series' credits start: dismisses the countdown and keeps watching.
  'player.watch_credits': 'Watch Credits',
  // Beside Watch Credits once a film's credits start: counts down, then opens post-play.
  'player.see_more': 'See More',
  // Shown in place of the track list when the release has several audio languages and the
  // browser exposes no way to choose between them. {langs} is a readable list.
  // Shown in the audio menu when tracks cannot be switched. Three different causes, three
  // different answers — a single generic message sent people to fix the wrong thing.
  'player.audio_locked': 'This file has {langs} audio, but its tracks could not be separated here. Try another source, or open this on a TV, where the player switches tracks natively.',
  'player.audio_dolby': 'This file’s audio is Dolby or DTS, which no browser can decode — that is why it plays silently. Pick a source with AAC audio, or open this on a TV, where Dolby plays natively.',
  'player.audio_unreadable': 'This source could not be opened for track switching — the host does not allow the page to read the file directly (only to play it). Picking another source usually fixes it; on a TV this limitation does not apply.',
  'ctl.pip_a': 'Picture in picture',
  'ctl.fs_a': 'Toggle fullscreen',
  'ctl.grain': 'Grain',
  'ctl.clarity': 'Clarity',
  // The scrubber becomes a real control on the TV build (the remote lands on it and Left/Right
  // move the playhead), so it needs a name a screen reader can announce.
  'player.seek': 'Seek',
  // Preset strengths for the picture-enhance controls, which are sliders on the web and four
  // fixed steps on the TV — a D-pad cannot leave a range input once it is on one.
  'menu.low': 'Low',
  'menu.medium': 'Medium',
  'menu.high': 'High',
  // Subtitle add-ons are asked over the network while the menu is already open, so the list has
  // a "still asking" state the old eager-fetch one never needed.
  'menu.loading_subs': 'Looking for subtitles…',
  'menu.sub_failed': 'That subtitle couldn’t be loaded — its host blocks direct downloads. Try another.',
  // The subtitle box's timing page: lines moved to fit the film's speech, by itself or by hand.
  'menu.sub_timing': 'Subtitle timing',
  'menu.sub_sync': 'Sync to the speech',
  'menu.sub_sync_busy': 'Listening…',
  'menu.sub_later': 'Show later',
  'menu.sub_earlier': 'Show earlier',
  'menu.sub_original': 'Original timing',
  'menu.sub_shift': 'Moved {n}',
  'menu.sub_sync_unsure': 'Couldn’t match these subtitles to the speech. Try again in another scene, or use the buttons above.',
  'menu.sub_sync_blocked': 'This video’s sound can’t be checked here. Use the buttons above.',
  // The player's episode rail (Down from the scrubber; the Episodes button on the web).
  'player.more_episodes': 'More Episodes',
  'player.now_playing': 'Now Playing',
  // Under the volume HUD on iOS, where a page cannot set the volume at all — the swipe there
  // only mutes and unmutes, and this says where the level itself went.
  'player.vol_ios': 'Volume: use the side buttons',
  // Pinch on a phone: the picture fills the screen, or shows whole again.
  'player.zoom_fill': 'Zoomed to fill',
  'player.zoom_original': 'Original',

  // discover / search / grid
  'search.ph': 'Search titles, people, genres…',
  'search.aria': 'Search titles, people, and genres',
  'filter.type': 'Type',
  'filter.all': 'All',
  'filter.movies': 'Movies',
  'filter.series': 'Series',
  'filter.genre': 'Genre',
  'filter.year': 'Year',
  'filter.rating': 'Rating',
  'filter.clear': 'Clear all ✕',
  'filter.any_year': 'any year',
  'filter.any_rating': 'any rating',
  'grid.load_more': 'Load more',
  'grid.loading': 'Loading…',
  'grid.no_results': 'No results for “{q}”.',
  'grid.no_titles': 'No titles found.',
  'cat.page': 'Page {x} of {y}',
  'cat.filtered': 'Filtered titles',
  'explore.results': 'Results for “{q}”',
  'explore.trending': 'Trending now',

  // continue watching
  'sec.continue': 'Continue Watching',

  // page rows (/api/rows — server row keys)
  'rows.because': 'Because You Watched {title}',
  'rows.new': 'What’s new?',
  'rows.new_episodes': 'New Episodes Weekly',
  'rows.trending': 'What’s everyone watching right now?',
  'rows.top10': 'What do others rate highly?',
  'rows.action': 'Blockbuster Action & Adventure',
  'rows.horror': 'Horror & Supernatural',
  'rows.awards': 'Award-Winning Cinema',
  'rows.scifi': 'Mind-Bending Sci-Fi & Thrillers',
  'rows.comedy': 'Comedy Hits',
  'rows.family': 'Family & Kids',
  'rows.binge': 'Binge-Worthy Series',
  'rows.limited': 'Limited Series (1 Season)',
  'rows.crime': 'Crime, Mystery & Legal Dramas',
  'rows.sitcom': 'Sitcoms & Workplace Comedies',
  'rows.worlds': 'Sci-Fi & Fantasy Worlds',
  'rows.shonen': 'Shonen Action & Adventure',
  'rows.isekai': 'Isekai & Fantasy Worlds',
  'rows.dark': 'Dark Fantasy & Psychological',
  'rows.romance': 'Slice of Life & Romance',
  'rows.films': 'Anime Feature Films',
  'rows.short': 'Short & Complete',

  // my space / my list
  'mylist.empty': 'Your list is empty. Add titles with the + button.',
  'myspace.my_list': 'My List',
  'myspace.nav_account': 'Account',
  // the film-strip nav's second line under "Settings" — short, it shares a narrow frame
  'myspace.settings_hint': 'Playback, subtitles, language',
  'myspace.stat_saved': 'Saved',
  'myspace.stat_watched': 'Watched',
  'myspace.stat_addons': 'Add-ons',
  'myspace.signed_in': 'Signed in',
  'myspace.browse': 'Discover more',
  // the sign-in card's row label, beside its button — one short line in a settings column
  'myspace.sync_hint': 'Sync across your screens',
  // sentence case on purpose: authctl.signin / authctl.logout are the legacy all-caps strings
  'myspace.sign_in': 'Sign in',
  'myspace.sign_out': 'Sign out',

  // TV Settings page (routes/TvSettings.tsx) — Prime Video's list on the left, in sentence case
  // (the settings cards' own heads are all-caps eyebrows). And the side rail's Main menu.
  'tvset.interface': 'Interface',
  'tvset.autoplay': 'Autoplay',
  'tvset.subtitles': 'Subtitles',
  'tvset.playback': 'Playback',
  'tvset.advanced': 'Advanced',
  'tvset.account': 'Account',
  'tvset.about': 'About',
  'tvset.guest': 'You are not signed in. Sign in to keep your list, history and add-ons on every screen.',
  'nav.main_menu': 'Main menu',

  // settings
  'settings.title': 'Settings',
  // AUDIO language, not the UI's. It labels the select bound to settings.audioLang
  // (English / Original) in the Playback card, and Settings already has a separate
  // 'settings.website_language' control — a bare "Language" leaves the reader to guess
  // which is which. en-base and ka.json ("აუდიო ენა") both say audio; this override
  // was the odd one out.
  'settings.language': 'Audio language',
  'settings.autoplay_next': 'Auto-play next episode',
  'settings.sub_size': 'Subtitle size',
  'settings.sub_italic': 'Italic subtitles',
  'settings.blur_unwatched': 'Blur unwatched episode stills',
  // TV build only — the row-preview switch. Worded as what it does on screen, not as the
  // performance trade-off behind it (see the note in stores/settings.ts).
  'settings.row_trailers': 'Play trailers on the home rows',
  // colour picker — the saturation/brightness square and the hue rail have no visible
  // label of their own, so they carry aria-only names (_a, per ctl.play_a / ui.nav_toggle_a).
  // The trigger reuses the row's visible settings.sub_color / sub_outline key instead.
  'settings.sub_sat_a': 'Saturation',
  'settings.sub_val_a': 'Brightness',
  'settings.sub_hue_a': 'Hue',
  // Account & legal card — deletion has to be reachable from inside the app for both
  // stores, and Attributions has to be reachable from Settings once the TV shells drop
  // the web footer that currently carries the only links to the legal pages.
  'settings.account_head': 'ACCOUNT & LEGAL',
  'settings.account_desc': 'Credits, licences, and removing your account',
  'settings.attributions': 'Attributions & licences',
  'settings.view': 'View',
  'settings.delete_what': 'Deleting your account is immediate and cannot be undone. It removes your profile, your saved list, your watch history and playback positions, and your installed add-on collection from our servers. Playback preferences held only in this browser stay until you clear it.',
  'settings.delete_account': 'Delete account',
  'settings.delete_confirm': 'Yes, delete permanently',
  'settings.delete_cancel': 'Keep my account',
  'settings.deleting': 'Deleting…',
  'settings.delete_err': 'Could not delete your account. Please try again.',

  // Public /delete-account page — the standalone, no-login-required URL Play has demanded
  // of every app with account creation since 2024-05-31, and the destination en-base's
  // legal.privacy_body has always promised. It is NOT a duplicate of the Settings card
  // above: that one is reached only by someone already signed in and already inside the
  // app, while this one has to stand alone for a reviewer or an ex-user who has deleted
  // the app and arrived cold from a store listing. So the copy here re-states the whole
  // story — what goes, what does not, that it cannot be undone — instead of assuming any
  // surrounding context, and the page reuses the ACTION strings from the settings group
  // (settings.delete_account / _confirm / _cancel / settings.deleting / settings.delete_err)
  // rather than shipping a second set of translations for identical buttons.
  'deleteAccount.title': 'Delete your GROLOO account',
  'deleteAccount.lede': 'This page deletes a GROLOO account and everything stored against it. You do not need the app installed to use it — signing in here is enough.',
  'deleteAccount.what_head': 'What gets deleted',
  // Enumerated deliberately and matched to what deleteUserAccount actually removes on the
  // server (the user record, the library document, the add-ons document, every session).
  // A vague "your data" here is the sentence a store reviewer rejects, and the one a
  // regulator reads against what the code does.
  'deleteAccount.what': 'Deleting removes your account record — your email address, your password, and any linked Google sign-in — along with your saved list, your watch history and playback positions, your installed add-on collection, and every session signed in to the account. Nothing is kept in a recoverable form and nothing is held back for reactivation.',
  'deleteAccount.what_local': 'Preferences that never left your device — playback settings, subtitle styling, and your chosen language — are stored in your browser or TV app, not on our servers. Deletion does not reach them; clear the app or site data to remove those too.',
  'deleteAccount.irreversible': 'This cannot be undone. There is no grace period, no archive, and no way for us to restore an account afterwards — to use GROLOO again you would have to create a new one.',
  'deleteAccount.signin_head': 'Sign in to continue',
  // Says the quiet part out loud: people arriving at a page titled "Delete your account"
  // are wary of a sign-in form on it, and the one thing that defuses that is promising
  // the credentials do not themselves trigger the deletion.
  'deleteAccount.signin_prompt': 'Only the account holder can delete an account, so sign in with the account you want removed. Signing in does nothing on its own — you still have to confirm on the next step.',
  'deleteAccount.signed_in_as': 'Signed in as {email}',
  'deleteAccount.done_head': 'Your account has been deleted',
  'deleteAccount.done_body': 'Your profile, your list, your history, and your add-ons are gone from our servers, and every device signed in to that account has been signed out. There is nothing left to do.',

  // addons
  'addons.title': 'Add-ons',
  'addons.install': 'Install',
  'addons.none': 'No community add-ons yet.',
  'addons.sync_note': 'Signed in? Your add-ons sync across your devices.',
  'addons.configure': 'Configure',
  'addons.enable': 'Add',
  'addons.remove': 'Remove',

  // UNLINKED ADD-ONS — now a LEGACY state, and no longer what a new device sees. Install
  // links sync with the account, so signing in on a TV brings the add-ons down ready to
  // use. The only rows that still land here are ones installed back when the account kept
  // the source but not the link; nothing anywhere still holds those URLs, so they cannot
  // be recovered and the user has to paste each one a final time. After that the add-on
  // syncs like every other.
  //
  // Everything below is written so that reads as a PROPERTY, not a fault. Three rules the
  // wording follows and translations should keep: (1) never apologise and never use
  // failure words — nothing broke, nothing was lost, the add-ons are still theirs; (2)
  // say plainly WHY the link is missing before asking for it, because "paste it again"
  // with no reason reads as the app having mislaid something; (3) say that it is ONCE and
  // that it then travels, because the old copy promised the opposite — that the link
  // could never follow them — and a user who read that will otherwise assume every future
  // device asks again.
  'addons.unlinked_head': 'Needs its link on this device',
  'addons.unlinked_count': '{n} waiting',
  'addons.unlinked_why': 'Your add-ons and their install links travel with your account, so a new device picks them up ready to use. These few are older than that: they were saved when your account kept the source but not the link, and the link they were installed with only ever existed on that device. They are still yours and still on your account. Paste each one here once and it syncs from then on, everywhere you sign in.',
  'addons.unlinked_tag': 'Link needed',
  // Shown in place of the origin on rows old enough to predate the server keeping one.
  // Lower case: it sits where a hostname would, and should not read as a heading.
  'addons.unlinked_origin_unknown': 'source not recorded',
  'addons.unlinked_row_hint': 'paste this add-on’s install link to use it here',
  'addons.unlinked_relink': 'Paste link',
  // Armed when a row's button is pressed and shown above the install box, which is where
  // the eye has just been sent. It names the add-on so the field cannot be typed into
  // blind, and repeats where the link is, because "the same link" is useless advice to
  // someone who does not know it still exists on the other device.
  'addons.relink_prompt': 'Pasting the install link for {name}. Use the same link you installed it with — for this add-on, the copy on your other device is the only one there is. Once it is here it syncs with your account.',
  'addons.relink_cancel': 'Cancel',
  // The dead-rail line in AddonRows' per-row ErrorBoundary fallback. Deliberately blames
  // nothing and offers no action: the user did not break it, cannot fix it, and the row's
  // own title is already on screen above this — so it says what happened and stops.
  'addons.row_failed': 'This add-on row could not be shown.',

  // Root crash panel (ErrorBoundary's default fallback). It renders when the app has
  // already failed, so the wording assumes the reader has lost the screen they were on
  // and needs one instruction, not an apology. RELOAD is caps to match the other primary
  // buttons that share .auth-submit (auth.login_cta, modal.watch) — a translation may
  // drop the caps where the script has no case, that is the translator's call.
  'error.title': 'Something went wrong',
  'error.body': 'Groloo hit an unexpected error and stopped drawing this screen.',
  'error.reload': 'RELOAD',

  // Home could not load (routes/Home.tsx). The screen asks again on its own, so the copy
  // says so — the button is for someone who would rather not wait.
  'home.down_title': 'Couldn’t load Groloo',
  'home.down_body': 'The server didn’t answer. Trying again on its own…',
  'home.down_busy': 'The server is getting too many requests from this network. Trying again on its own…',
  'home.retry': 'Try again',

  // auth
  'auth.kicker': '// sign in to manage add-ons & settings',
  'auth.tab_login': 'LOG IN',
  'auth.tab_signup': 'SIGN UP',
  'auth.or': 'or',
  'auth.name': 'FIRST NAME',
  'auth.surname': 'SURNAME',
  'auth.dob': 'DATE OF BIRTH',
  'auth.dob_hint': 'GROLOO is an 18+ service — we ask only to confirm you are old enough.',
  'auth.email': 'EMAIL',
  'auth.password': 'PASSWORD',
  'auth.show': 'SHOW',
  'auth.hide': 'HIDE',
  'auth.pass_hint': 'min 8 characters · 1 letter · 1 number',
  'auth.login_cta': 'LOG IN ▶',
  'auth.signup_cta': 'CREATE ACCOUNT ▶',
  'auth.switch_no_account': 'No account?',
  'auth.switch_have_account': 'Already have an account?',
  'auth.create_one': 'Create one →',
  'auth.login_link': 'Log in →',
  'auth.note': 'Browsing the catalog stays open — sign in only to install add-ons.',
  'auth.dismiss_aria': 'Close and keep browsing the catalog',
  'auth.err_email': 'Enter a valid email address.',
  'auth.err_pass': 'Password must be at least 8 characters with a letter and a number.',
  // 18, matching the Terms' eligibility clause — the number in the message and the
  // number in AuthModal's MIN_AGE have to move together or the copy lies.
  'auth.err_age': 'You must be at least 18 years old to create an account.',
  'auth.err_generic': 'Something went wrong. Please try again.',
  'auth.signin': 'Sign in',

  /* TV sign-in (TvAuthModal) — the pairing screen the `--mode tv` build shows instead of
   * the web form card. Every string here is read from a sofa, so the constraint is not
   * length but WHAT IT ASKS THE READER TO DO: the three steps are the whole interface,
   * and they are numbered because a viewer glancing up between presses on a phone needs
   * to find their place again. `step_open` names the site the SERVER advertises (the code
   * substitutes it in) rather than a hard-coded host — see prettyUrl in TvAuthModal.
   * The sign-up path is deliberately never spelled out as a separate flow: creating an
   * account and approving a code are the same three steps on the same web page, and
   * describing them as two things would double the apparent cost of getting in. */
  'tvauth.title': 'Sign In From Another Device',
  // Prime Video's "Two ways to sign in" (TvAuthModal, Nov 9).
  'tvauth.two_ways': 'Two ways to sign in',
  'tvauth.scan_head': 'Scan QR code',
  'tvauth.scan_text': 'Use your camera app or QR code reader on your mobile device.',
  'tvauth.scan_note': 'Make sure the QR code is clearly visible on your device’s screen. When connected, this page automatically updates.',
  'tvauth.or': 'OR',
  'tvauth.web_head': 'On the web',
  'tvauth.web_1': 'Go to {url} on your mobile device or computer.',
  'tvauth.web_2': 'Sign in or create an account.',
  'tvauth.web_3': 'Enter the following code:',
  'tvauth.web_note': 'When connected, this page automatically updates.',
  // 'tvauth.kicker' and 'tvauth.step_open' are no longer rendered on TV: the kicker restated the
  // title, and "go to <url>" is the QR code's job now. Both keys stay so the external
  // groloo-translations files that already carry them do not 404 against a missing entry.
  'tvauth.kicker': '// no typing — approve this TV from any signed-in device',
  'tvauth.step_open': 'On your phone or computer, go to',
  'tvauth.qr_aria': 'QR code — scan it to open the sign-in page with this code filled in',
  // No longer "…or open the address below": the caption under the QR is gone, so there is no
  // address below to open. Copy must not name something that is not on screen.
  'tvauth.step_account': 'Scan the code with your phone and sign in.',
  'tvauth.step_code': 'Approve this TV when your phone asks.',
  'tvauth.code_label': 'YOUR CODE',
  'tvauth.expires_in': 'Expires in {time}',
  'tvauth.new_code': 'Get a new code',
  'tvauth.retry': 'Try again',
  'tvauth.expired': 'This code expired. Get a new one to carry on.',
  'tvauth.denied': 'Sign-in was rejected on the other device.',
  'tvauth.err_code': 'Couldn’t reach GROLOO to get a code. Check the TV’s network and try again.',
  'tvauth.err_busy': 'Too many TVs are pairing right now — try again in a minute.',
  'tvauth.use_email': 'No other device? Sign in with email instead →',
  'tvauth.use_code': '← Back to the code',
  'tvauth.email_title': 'Sign in with email',
  'tvauth.email_kicker': '// this one needs the on-screen keyboard',
  /* One box carrying BOTH statements, because on a TV each extra control is another
   * journey across an on-screen keyboard — and both are things the user must actively
   * affirm rather than have assumed. 18 matches MIN_AGE in lib/authRules.ts and the
   * Terms' eligibility clause; the three have to move together or the copy lies. */
  'tvauth.terms_accept': 'I am 18 or older and I accept the',
  'tvauth.err_terms': 'Confirm you are 18 or older and accept the Terms to create an account.',

  // device link (#/link) — the phone-side claim screen for a code shown on a TV.
  // Every string here is read on a 5" screen by someone who has just been told to
  // "go to groloo.vercel.app/link", so it stays short and names the TV, not the
  // protocol. The warning is not decoration: reverse phishing (someone sends you a
  // code and your account signs into THEIR TV) is the one attack RFC 8628 cannot
  // close, and this sentence is the mitigation. It leads, and it must keep leading.
  'link.title': 'Link a TV',
  'link.lede': 'Signing in on a TV is easier from here. Enter the code your TV is showing and we’ll sign it in to this account.',
  'link.warn': 'Only enter a code you can see on a TV in front of you — never a code someone sent you.',
  'link.code_label': 'Code from your TV',
  'link.code_hint': 'Eight characters — spaces and dashes don’t matter.',
  'link.continue': 'Continue',
  'link.checking': 'Checking…',
  'link.signin_cta': 'Sign in to continue',
  'link.signin_why': 'Linking signs your TV into your account, so we need to know whose it is. Your code is kept while you sign in.',

  'link.confirm_head': 'Sign this device in?',
  'link.confirm_body': 'This signs the device below in as {email}, and it stays signed in until you sign it out there.',
  'link.device_prefix': 'The device asking is described as:',
  'link.device_unknown': 'A device that didn’t say what it is',
  'link.expires_in': 'This code expires in {time}',
  'link.approve': 'Yes, sign it in',
  'link.approving': 'Signing in…',
  'link.deny': 'No, that isn’t my TV',
  'link.denying': 'Rejecting…',

  'link.done_head': 'Your TV is signed in',
  'link.done_body': 'It should show {email} within a few seconds. You can close this page.',
  'link.rejected_head': 'Request rejected',
  'link.rejected_body': 'Nothing was signed in, and the code is now dead. If it really was your own TV, get a new code there and try again.',
  'link.another': 'Link another device',
  /* The account popup (LinkTvModal). Same flow as the page above and deliberately the
   * same strings for everything that is genuinely the same — only the framing differs,
   * because the reader arrived from their own account menu rather than from a TV telling
   * them a URL, and so already knows why they are here. `warn` is NOT re-worded for the
   * popup: it is the anti-reverse-phishing sentence, and it earns its place unchanged. */
  'link.popup_kicker': '// enter the code showing on your TV',
  'link.popup_lede': 'Your TV is showing an eight-character code. Type it here and we’ll sign that TV in to this account.',
  'link.done_close': 'Done',
  'link.dismiss_aria': 'Close without linking a TV',

  // Wording tracks the server's messages for the same machine codes — a user who sees
  // both (page copy here, raw API text in a support screenshot) should read one story.
  'link.err_invalid': 'That code doesn’t look right — check the characters on your TV.',
  'link.err_expired': 'That pairing code has expired — get a new one on your TV.',
  'link.err_used': 'That code has already been used. Get a new one on your TV.',
  'link.err_rate': 'Too many attempts. Wait a few minutes, then try again.',
  'link.err_signedout': 'Your session ended. Sign in again to link your TV.',
  'link.err_generic': 'Something went wrong. Please try again.',

  // What the device SAYS it is. Every word of it is self-reported by whoever asked for
  // the code and verified by nobody, which is why link.device_prefix frames the whole
  // block as a description rather than asserting it. Only `platform` is constrained —
  // the server coerces it to this enum — so it is the only part rendered from our own
  // vocabulary instead of theirs.
  'link.platform_webos': 'An LG TV (webOS)',
  'link.platform_androidtv': 'An Android TV device',
  'link.platform_tizen': 'A Samsung TV (Tizen)',
  'link.platform_browser': 'A web browser',
  'link.platform_other': 'A device',

  'common.loading': 'Loading…',

  /* Reporting and blocking — Google Play's User Generated Content policy requires
   * in-app reporting, a blocking mechanism, accepted terms and demonstrable action.
   *
   * The wording avoids promising an outcome anywhere. "We review every report" is a
   * commitment to a human process; "Thanks — we'll take a look" is not, and only one of
   * them is true for a service run by one person. The Terms already carry the
   * repeat-infringer clause that gives the queue its teeth, so the sheet does not need
   * to restate it. */
  'report.cta': 'Report',
  'report.title': 'Report this',
  'report.reason_head': 'What is wrong with it?',
  'report.reason_copyright': 'Copyright infringement',
  'report.reason_illegal': 'Illegal content',
  'report.reason_malware': 'Malware or unsafe links',
  'report.reason_sexual': 'Sexual or explicit content',
  'report.reason_violence': 'Violence or hate',
  'report.reason_misleading': 'Misleading or spam',
  'report.reason_other': 'Something else',
  // Stated inside the sheet rather than after submission, so someone who came to file a
  // formal notice can still act on it. The address is the designated agent in the Terms.
  'report.copyright_note': 'Formal copyright notices go to our designated agent — see the DMCA policy in the Terms. Reporting here flags it for review but is not a takedown notice.',
  'report.detail_label': 'Anything else? (optional)',
  'report.detail_ph': 'What did you see?',
  'report.also_block_addon': 'Also hide this add-on from my apps',
  'report.also_block_title': 'Also hide this title from my apps',
  'report.submit': 'Send report',
  'report.sending': 'Sending…',
  'report.done': 'Close',
  'report.sent_title': 'Report sent',
  'report.sent_body': 'Thanks — this has been added to the review queue.',
  'report.footer': 'Groloo does not host any media. Add-ons are third-party services you chose to install.',
  'report.err_rate': "You've sent a lot of reports recently. Try again a little later.",
  'report.err_signedout': 'Your session ended. Sign in again to send this report.',
  'report.err_generic': 'Something went wrong. Please try again.',

  // Hiding is per-account and syncs across devices; the labels say "my apps" rather than
  // "this device" because that is what actually happens.
  // Sign-up terms acceptance. The sentence names what is being agreed to rather than
  // saying "the terms", because a checkbox whose label is a pronoun is not informed consent.
  'auth.terms_accept': "I'm 18 or over and I agree to the",
  'auth.terms_link': 'Terms',
  'auth.legal_link': 'DMCA & Takedown Policy',
  'auth.err_terms': 'Please accept the Terms to create an account.',

  'addons.hide': 'Hide',
  'addons.unhide': 'Unhide',
  'addons.hidden_tag': 'Hidden',
  'blocks.hidden_note': 'Hidden by you. Its catalogs stay out of Home, Search and Browse until you unhide it.',

  // Install sheet (InstallAddonModal)
  'addons.install_open': '+ Install add-on',
  'addons.install_title': 'Install an add-on',
  'addons.install_kicker': 'Paste the manifest link of a community add-on',
  'addons.install_url_label': 'Manifest URL',
  'addons.resp_head': 'Your responsibility',
  'addons.resp_1': 'Community add-ons are made by independent third parties. GROLOO does not create, host, review or control them.',
  'addons.resp_2': 'You choose what to install. Whatever an add-on shows or links to is your responsibility — make sure you are allowed to access it where you live.',
  'addons.resp_3': 'Only install add-ons from sources you trust. A configured link can contain your personal keys — do not share it.',
  'addons.resp_4': 'GROLOO hosts no video files and stores no media on its servers.',
  'addons.resp_agree': 'I understand that installing and using this add-on is my own responsibility.',
  'addons.install_sync_on': 'Installed add-ons sync live to your other signed-in devices.',
  'addons.install_sync_off': 'Sign in to sync your add-ons across your devices.',
  // TV search page: the on-screen keyboard's two wide keys (read aloud; they show glyphs).
  'search.key_space': 'Space',
  'search.key_delete': 'Delete',
  // Explore: results from installed add-ons' searchable catalogs
  'search.from_addons': 'From your add-ons',
  'search.addons_searching': 'Searching your add-ons…',
  'search.addons_searching_n': 'Searching your add-ons… {done}/{total}',
  'search.addons_none': 'No matches in your add-ons.',

  // Info at a glance — the callouts beside a title's name (lib/glance.ts)
  'glance.coming': 'Coming {when}',
  'glance.out_today': 'Out Today',
  'glance.premieres_today': 'Premieres Today',
  'glance.today': 'Today',
  'glance.tomorrow': 'Tomorrow',
  'glance.new_season': 'New Season',
  'glance.new_season_on': 'New Season {when}',
  'glance.new_series': 'New Series',
  'glance.new_episode': 'New Episode',
  'glance.new_episode_on': 'New Episode {when}',
  'glance.top10_movies': '#{n} in Movies This Week',
  'glance.top10_shows': '#{n} in Shows This Week',
  'glance.oscar_winner': 'Oscar Winner',
  'glance.oscar_nominee': 'Oscar Nominee',
  'glance.emmy_winner': 'Emmy Award Winner',
  'glance.emmy_nominee': 'Emmy Nominee',
  'glance.award_winner': '{name} Winner',
  'glance.award_nominee': '{name} Nominee',
  'glance.love': 'We think you’ll love this',
  'glance.new_release': 'New Release',
  'glance.top_rated': 'Top Rated',
  'glance.top10_anime': '#{n} in Anime This Week',
  'glance.trending': 'Trending Now',
  'glance.because_watched': 'Because you watched {title}',
  'glance.because_liked': 'Because you liked {title}',
  'glance.fan_favorite': 'Fan Favorite',
  'glance.hidden_gem': 'Hidden Gem',
  'glance.classic': 'Timeless Classic',
  'glance.binge_seasons': '{n} Seasons to Binge',
  // The mood line: what a title's genre promises, the floor every billboard can stand on.
  'glance.mood_horror': 'Spine-Chilling',
  'glance.mood_comedy': 'Laugh-Out-Loud',
  'glance.mood_romance': 'Swoon-Worthy',
  'glance.mood_documentary': 'Eye-Opening',
  'glance.mood_music': 'Music to Your Ears',
  'glance.mood_western': 'Wild West Adventure',
  'glance.mood_history': 'Epic Saga',
  'glance.mood_scifi': 'Mind-Bending Sci-Fi',
  'glance.mood_fantasy': 'Magical Worlds',
  'glance.mood_animation': 'Beautifully Animated',
  'glance.mood_family': 'Fun for Everyone',
  'glance.mood_mystery': 'Keeps You Guessing',
  'glance.mood_crime': 'Gripping Crime',
  'glance.mood_thriller': 'Edge-of-Your-Seat',
  'glance.mood_action': 'Pulse-Pounding Action',
  'glance.mood_adventure': 'Epic Adventure',
  'glance.mood_drama': 'Deeply Moving',

  // The three thumbs (RateButtons)
  'rate.cta': 'Rate',
  'rate.down': 'Not for me',
  'rate.up': 'I like this',
  'rate.love': 'Love this!',
  'rate.thanks': 'Thanks — your picks will get better',

  // Picked for you: the home row
  'sec.top_picks': 'Today’s Top Picks for You',

  // Post-play: the screen See More opens when the credits roll
  'postplay.label': 'Up next',
  'postplay.because': 'More like {title}',
  'postplay.watch': 'Watch',
  'postplay.close': 'Close',
  'settings.postplay': 'Show trailers and picks when a film ends',
};

export const EN: Record<string, string> = { ...EN_BASE, ...SEED };
