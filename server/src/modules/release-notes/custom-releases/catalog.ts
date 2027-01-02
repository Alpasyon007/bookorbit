import type { ReleaseNote } from '@bookorbit/types';

export const CUSTOM_RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    version: 'v3.14.0-custom.5',
    name: 'Custom revision 5: tap to turn pages in the Android app',
    date: '2027-01-02',
    highlights: [
      {
        icon: 'Pointer',
        title: 'Tap to turn pages',
        body: 'In the Android app, tap the right side of the page for the next one, the left side to go back and the middle for the controls. Under Display > Layout you can give most of the page to the next one, or turn taps off.',
        media: [],
      },
      {
        icon: 'GalleryHorizontal',
        title: 'Choose how pages turn',
        body: 'Slide the page along with your finger, fade to the next one, or change it at once with no animation.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.14.0-custom.5',
    changelogBody: [
      '### Custom changes',
      '- Turn pages in the Android app with a tap. Choose between both sides, mostly the next page, or off.',
      '- Add a page turn animation setting to the book reader in the app: slide, fade or none. Slide is the default unless the device asks for less motion.',
      '- Use the same tap areas for PDFs shown one page at a time in the app.',
      '- Keep the reader on the current page when the next chapter cannot be loaded.',
      '',
      'Both settings are kept on each device and need the Android app from this release. The book reader in the browser is unchanged. This revision adds no database migrations. This is a modified fork, not an official release.',
    ].join('\n'),
  },
  {
    version: 'v3.14.0-custom.4',
    name: 'Custom revision 4: a new reader in the Android app',
    date: '2027-01-01',
    highlights: [
      {
        icon: 'BookOpen',
        title: 'A new reader in the Android app',
        body: 'Tap the page to show or hide the controls. The bottom bar has a progress line you can drag, go-to-page and labelled buttons, and both bars match the colour of the page.',
        media: [],
      },
      {
        icon: 'PanelBottom',
        title: 'Make the page footer your own',
        body: 'Start from a ready-made style, or choose what goes left, centre and right. Add a progress line for the chapter or the book, and check it all in a live preview.',
        media: [],
      },
      {
        icon: 'Palette',
        title: 'Simpler reading settings',
        body: 'Theme, text, layout and footer share one sheet in the app. The book stays visible behind it, so you see each change as you make it.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.14.0-custom.4',
    changelogBody: [
      '### Custom changes',
      '- Give the Android app its own book reader controls, settings sheet and page footer.',
      '- Remove the Fullscreen button from the book, comic and PDF readers in the app, which already fills the screen.',
      '- Hide the Android system bars together with the reader controls, and keep text clear of the camera cutout.',
      '- Show or hide the PDF toolbar in the app with a tap on the page.',
      '- Return the book reader in the browser to the original BookOrbit controls, settings and footer. The reading companion button is no longer in its top bar; select text and choose "Who is this?" to open it.',
      '',
      'The new reader needs the Android app from this release. This revision adds no database migrations. This is a modified fork, not an official release.',
    ].join('\n'),
  },
  {
    version: 'v3.14.0-custom.3',
    name: 'Custom revision 3: Android app download',
    date: '2026-12-31',
    highlights: [
      {
        icon: 'Smartphone',
        title: 'Download the Android app from the website',
        body: 'Open Settings > Custom Patches > Preferences and press Download to get the BookOrbit++ Android app from your server.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.14.0-custom.3',
    changelogBody: [
      '### Custom changes',
      '- Add a download button for the BookOrbit++ Android app to the custom patch preferences. It shows the version and size, and says so when the server does not include the app.',
      '',
      'This revision adds no database migrations. This is a modified fork, not an official release.',
    ].join('\n'),
  },
  {
    version: 'v3.14.0-custom.2',
    name: 'BookOrbit 3.14 with username changes and app updates',
    date: '2026-12-31',
    highlights: [
      {
        icon: 'UserPen',
        title: 'Administrators can change usernames',
        body: 'Edit a username in the user form. The person stays signed in, and the audit log keeps their earlier events with them.',
        media: [],
      },
      {
        icon: 'Smartphone',
        title: 'Android app updates from your server',
        body: 'When a release carries the BookOrbit++ Android app, the app can download it from your server and hand it to Android to install.',
        media: [],
      },
      {
        icon: 'BookOpen',
        title: 'Built on BookOrbit 3.14',
        body: 'Narrator requests, audiobook Up Next, Discover and reading session edits join the custom features.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.14.0-custom.2',
    changelogBody: [
      '### Custom changes',
      '- Move the custom patches to BookOrbit 3.14.0.',
      '- Let administrators change usernames. Only a superuser can rename a superuser. KOReader and OPDS usernames are separate and do not change.',
      '- Record the previous and new username in the audit log, and filter the log by account.',
      '- Serve the BookOrbit++ Android app to signed-in users when the release includes it. The app checks the package and asks before it downloads or installs.',
      '- Use the built-in Google Books cover source once an administrator turns it on, and keep the metadata source otherwise.',
      '- Stop the Android back button closing the app, and keep full-height panels out from under the status bar.',
      '',
      'This release adds upstream migrations 0185 through 0193. Back up the database before upgrading. Updating from the server needs an Android app version that supports it, installed by hand once. This is a modified fork, not an official release.',
    ].join('\n'),
  },
  {
    version: 'v3.13.0-custom.2',
    name: 'Custom revision 2: activity, constellations and app routes',
    date: '2026-12-21',
    highlights: [
      {
        icon: 'Smartphone',
        title: 'The BookOrbit++ app features are back',
        body: "Notebook, Year in Review, photo scans, the reading companion and the story guide work in the BookOrbit++ Android app again. The server serves them through the fork's own routes, with the usual permissions and library access.",
        media: [],
      },
      {
        icon: 'BookOpen',
        title: 'Constellations and a new Activity page in the app',
        body: 'See how the people, places and terms in a story guide are tied to each other, up to the page you are on, and replay how they met. Activity shows your year as a dial, your finished books as a shelf and your achievements in orbit.',
        media: [],
      },
      {
        icon: 'BookPlus',
        title: 'Book requests that fit a phone',
        body: 'The app puts the title, author, format and Search on one screen, searches by a scanned barcode and opens books you already own.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.13.0-custom.2',
    changelogBody: [
      '### Custom changes',
      '- Add BookOrbit++ routes under /api/v1/bookorbitpp for story guide content, fixes and edits, reading help, photo scans, the notebook, Year in Review, highlight colour names and achievement celebrations. Any signed-in session may call them, API keys may not, and permissions, library access and the AI budget apply as before. The routes upstream keeps for its own apps are unchanged.',
      '- Add Constellations, the Activity page and a phone layout for book requests to the BookOrbit++ Android app.',
      '- Keep offline downloads to the Android app. A browser no longer offers them and frees what earlier versions stored.',
      '- Read the home-screen widget from the dashboard batch route, and give finished books in My Reading their page count.',
      '- Fix a second scrollbar beside the book page on wide screens.',
      '',
      'This revision adds no database migrations. The matching Android app needs this server version for the features above. This is a modified fork, not an official release.',
    ].join('\n'),
  },
  {
    version: 'v3.13.0-custom.1',
    name: 'Custom revision 1: upstream 3.13.0',
    date: '2026-12-21',
    highlights: [
      {
        icon: 'BookOpen',
        title: 'Upstream 3.13.0 with BookOrbit++',
        body: 'PDF bookmarks and upstream improvements retain native audiobook playback, Series Grid, series requests, cover sources, Search Again and bulk queues. Protected app features require upstream app verification.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.13.0-custom.1',
    changelogBody:
      'Merged upstream 3.13.0. Retained BookOrbit++ reader and native playback integration. The former open app routes switch is retired: upstream app verification is enforced, so BookOrbit++ loses access to protected app-only services unless it meets upstream verification requirements. Story Guide sharing is removed; protected guide content and fixes require an eligible release app. Includes upstream migrations 0180 through 0184. Back up database and app data before deployment. This is a modified fork, not an official release.',
  },
  {
    version: 'v3.12.0-custom.3',
    name: 'Custom revision 3: search again for requests',
    date: '2026-12-15',
    highlights: [
      {
        icon: 'RefreshCw',
        title: 'Search again for a request that found nothing',
        body: 'Run the automatic release search again from a request row, a selection or the request drawer. You can lower the minimum score for that one search, and sending a low-scoring release by hand now asks for confirmation first.',
        media: [],
      },
      {
        icon: 'BookPlus',
        title: 'Request a series has its own tab',
        body: 'The series catalog moves out of the book search into a tab between Request a book and My requests. A batch that is running keeps going while you look at another tab.',
        media: [],
      },
      {
        icon: 'Smartphone',
        title: 'Pages that fit phone screens',
        body: 'Page headers, Settings and the book page use the full width of a phone, and book page tabs that do not fit move to a More menu instead of scrolling.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.12.0-custom.3',
    changelogBody: [
      '### Custom changes',
      '- Requests: Search again runs the automatic release search once more for an approved or failed request, from the row menu, the bulk actions and the request drawer. It is offered to whoever may pick a release for that request, and it runs even when automatic grabbing is off.',
      '- Requests: a search can use a lower minimum score, down to 50, or ignore the release profile, for that one search only. Selections are searched one request at a time.',
      '- Requests: sending a release that scores below the automatic minimum from the release picker asks for confirmation and shows the score breakdown.',
      '- Requests: Request a series moves into its own tab. The tab strip scrolls on phones and answers the arrow keys.',
      '- Phones: page headers wrap their actions under the title, Settings and the book page drop their panel frame, book page tabs that do not fit move to a More menu, and the book page cover tint runs to the screen edges.',
      'No new migrations. Back up the database and app data before deployment. This is a modified fork, not an official release.',
    ].join('\n\n'),
  },
  {
    version: 'v3.12.0-custom.2',
    name: 'Custom revision 2: BookOrbit++ for Android',
    date: '2026-12-14',
    highlights: [
      {
        icon: 'Smartphone',
        title: 'Server support for the BookOrbit++ Android app',
        body: 'Signed-in sessions can use the routes the app features need, such as story guides, the notebook and Year in Review, without an extra setting. Audiobook speeds up to 4x are saved, and reader footer choices sync with your account.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.12.0-custom.2',
    changelogBody: [
      '### Custom changes',
      '- Open the routes upstream reserves for its attested apps to signed-in sessions by default. FORK_OPEN_APP_ROUTES=false restores upstream behaviour; API keys stay refused.',
      '- Accept saved audiobook playback speeds up to 4x.',
      '- Store the reader page footer choices (left side, right side, hidden) with the reader preferences.',
      '- Web client: notebook, Year in Review, activity, camera scans, reading companion, in-reader story guide, offline downloads, a tidier phone reader header and a configurable page footer.',
      'No new migrations. Back up the database and app data before deployment. This is a modified fork, not an official release.',
    ].join('\n\n'),
  },
  {
    version: 'v3.12.0-custom.1',
    name: 'Custom revision 1: upstream 3.12.0',
    date: '2026-12-10',
    highlights: [
      {
        icon: 'BookOpen',
        title: 'Upstream 3.12 with retained custom library tools',
        body: 'Story Guide files and sharing, native background generation, highlight imports and achievement resets join the retained Series Grid, series requests, custom settings and metadata cover sources. Existing bulk Story Guide runs continue through the native generation worker.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.12.0-custom.1',
    changelogBody: [
      '### Custom changes',
      '- Integrate upstream v3.12.0 while retaining custom library tools and the independently versioned UK metadata companion at 0.1.0.',
      '- Use upstream Story Guide generation workers for custom bulk selections. Preserve old run history, counters and remaining selections when converting the legacy action kind.',
      '- Preserve canonical upstream migrations through 0179 and reconcile the published fork 0162 and 0171 collisions without deleting ledger history or library data.',
      'Back up the database and app data before deployment. Image rollback does not reverse migrations. This is a modified fork, not an official release.',
    ].join('\n\n'),
  },
  {
    version: 'v3.11.0-custom.1',
    name: 'Custom revision 1: upstream 3.11.0',
    date: '2026-12-01',
    highlights: [
      {
        icon: 'BookOpen',
        title: 'Upstream 3.10 and 3.11 features',
        body: 'Book editions, half-star ratings, read-only libraries, comic notes and request uploads join the retained custom Series Grid, series requests, cover sources and bulk Story Guide builds. The optional UK metadata companion stays at 0.1.0.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.11.0-custom.1',
    changelogBody: [
      '### Custom changes',
      '- Integrate upstream v3.10.0 and v3.11.0 while retaining custom settings and bulk Story Guide builds.',
      '- Preserve published custom.2 database history while applying upstream editions migration 0162 and migrations through 0170. Generated migration 0171 retains the Story Guide bulk action for fresh and upstream installations.',
      '- Keep the UK metadata companion independently versioned at 0.1.0.',
      'Back up the database and app data before deployment. Image rollback does not reverse migrations. This is a modified fork, not an official release.',
    ].join('\n\n'),
  },
  {
    version: 'v3.9.0-custom.2',
    name: 'Custom revision 2: bulk Story Guide builds',
    date: '2026-11-22',
    highlights: [
      {
        icon: 'BookOpen',
        title: 'Build Story Guides from your library',
        body: 'Select books in the library, then choose Build Story Guides from More actions. You can also use Select all for the current results. Confirm the selection to queue background builds and follow them in Jobs. Existing guides are skipped, and normal AI cost limits apply.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.9.0-custom.2',
    changelogBody: [
      '### Custom changes',
      '- Add Build Story Guides to library bulk actions for selected books or all current matching results.',
      '- Queue background Story Guide builds and report queued, skipped and failed counts. Follow the builds in Jobs.',
      '- Skip existing guides, active builds and books without usable text. Builds use the existing AI permissions and cost limits.',
      'Based on upstream v3.9.0. Includes database migration 0162 for the new bulk action.',
    ].join('\n\n'),
  },
  {
    version: 'v3.9.0-custom.1',
    name: 'Custom revision 1: upstream 3.9.0',
    date: '2026-11-22',
    highlights: [
      {
        icon: 'BookOpen',
        title: 'Updated to upstream 3.9.0',
        body: 'Keep the custom Series Grid, series requests, sidebar preferences and metadata cover sources on the official 3.9.0 base. The optional UK metadata companion remains independently versioned at 0.1.0.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.9.0-custom.1',
    changelogBody:
      '### Custom changes\n\n- Integrate official upstream v3.9.0 while retaining the custom patch history and settings.\n- Keep the UK metadata companion on its independent 0.1.0 release.\n\nThe upstream upgrade applies database migrations 0143 through 0161. Back up the database and app data before deployment. Image rollback alone does not reverse migrations. This is a modified fork, not an official release.',
  },
  {
    version: 'v3.8.0-custom.11',
    name: 'Custom revision 11: external UK metadata providers',
    date: '2026-11-14',
    highlights: [
      {
        icon: 'Image',
        title: 'UK cover sources move to External Providers',
        body: 'An administrator can run the UK metadata companion and register Hachette UK, Waterstones Jackets and Foyles Jackets under Settings > Metadata > Providers > External. Enabled providers that supply covers appear in cover search.',
        media: [],
      },
      {
        icon: 'SlidersHorizontal',
        title: 'Choose your default cover source',
        body: 'If your default was one of the old retailer sources, cover search starts with DuckDuckGo. You can choose another default under Settings > Appearance > Book Covers.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.11',
    changelogBody: [
      '### Custom changes',
      '- Replace the retired DuckDuckGo retailer searches with an optional UK metadata companion. Add it as three HTTP providers under Settings > Metadata > Providers > External. See the [setup guide](https://github.com/Alpasyon007/bookorbit/blob/v3.8.0-custom.11/providers/uk-metadata/README.md) for the service URLs and registration steps.',
      '- External providers use the normal provider enable switches. Custom Patches still controls whether built-in metadata providers appear in cover search. Saved patch preferences carry forward, and a retired cover default falls back to DuckDuckGo.',
      '- Waterstones and Foyles results use Open Library metadata with covers verified against the relevant retailer jacket source. Cover availability varies by edition.',
      'Based on upstream v3.8.0. No database migration is required.',
    ].join('\n\n'),
  },
  {
    version: 'v3.8.0-custom.10',
    name: 'Custom revision 10: custom patch settings',
    date: '2026-11-14',
    highlights: [
      {
        icon: 'SlidersHorizontal',
        title: 'Customize the fork in Settings',
        body: 'Find Custom Patches below Server in Settings. Your preferences apply to your account. Administrators can set which custom features are available across the server.',
        media: [],
      },
      {
        icon: 'LayoutGrid',
        title: 'Tailor Series Grid and the sidebar',
        body: 'Choose the series hierarchy direction, depth and group order. Set where standalone books appear and adjust the headings. You can also choose which extra links appear in the sidebar footer.',
        media: [],
      },
      {
        icon: 'BookPlus',
        title: 'Choose request defaults and cover sources',
        body: 'Set the starting format and selection for series requests, and choose whether to show Request all. Choose which retailer and metadata sources appear in cover search, including All Sources.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.10',
    changelogBody:
      '### Custom changes\n\n- Add personal preferences and administrator policy under Settings > Custom Patches. Defaults preserve the existing experience.\n- Configure Series Grid hierarchy direction, group order, depth, direct and ungrouped book placement, Standalone label, heading indentation and dividers.\n- Choose the GitHub, support, iOS and Android links shown in the sidebar footer.\n- Set the series request format and initial selection, and show or hide Request all. A batch rechecks saved settings before continuing and reports partial progress if interrupted.\n- Choose retailer and metadata cover sources. The same choices govern direct searches and All Sources. Default cover source and provider setup are available from the existing settings pages.\n\nBased on upstream v3.8.0. This change adds no database migrations or dependencies.',
  },
  {
    version: 'v3.8.0-custom.9',
    name: 'Custom revision 9: consistent author sorting in Series Grid',
    date: '2026-11-14',
    highlights: [
      {
        icon: 'LayoutGrid',
        title: 'Consistent author sorting in Series Grid',
        body: 'Series Grid uses the first credited author’s current sort name. Books by the same author follow your next sort choice, such as the publication year recorded in your library.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.9',
    changelogBody:
      '### Custom changes\n\n- Use the first credited author’s current sort name for the Author tier in Series Grid. Later sort tiers apply consistently when books share the same author sort name.\n\nBased on upstream v3.8.0. This change adds no database migration.',
  },
  {
    version: 'v3.8.0-custom.8',
    name: 'Custom revision 8: aligned Series Grid headings',
    date: '2026-11-14',
    highlights: [
      {
        icon: 'LayoutGrid',
        title: 'Aligned series headings',
        body: 'Subseries titles and dividers now align with their parent series in Series Grid. Subseries are still grouped under their parents.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.8',
    changelogBody:
      '### Custom changes\n\n- Align nested Series Grid titles and dividers with the parent series. Heading levels and book grouping are preserved.\n\nBased on upstream v3.8.0. This change adds no database migration.',
  },
  {
    version: 'v3.8.0-custom.7',
    name: 'Custom revision 7: continuous Series Grid rows',
    date: '2026-11-13',
    highlights: [
      {
        icon: 'LayoutGrid',
        title: 'Series stay together as the grid loads',
        body: 'Books in the same series now stay under one heading as more books load, and fill the available space in each row.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.7',
    changelogBody:
      '### Custom changes\n\n- Keep matching Series Grid paths under one heading as adjacent pages load. Fill partial rows across page boundaries when the current column count allows it.\n\nBased on upstream v3.8.0. This change adds no database migration.',
  },
  {
    version: 'v3.8.0-custom.6',
    name: 'Custom revision 6: standalone books within series',
    date: '2026-11-13',
    highlights: [
      {
        icon: 'LayoutGrid',
        title: 'Standalone books within a series',
        body: 'When a series has visible subseries, books that belong directly to that series now appear under a Standalone heading after its subseries. This also works at deeper levels. Books with no series remain under the main Standalone heading.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.6',
    changelogBody:
      '### Custom changes\n\n- Put books that belong directly to a parent series under a local Standalone heading after its visible subseries. Apply the current sort within each group.\n- Keep headings consistent across pages and use the normal series heading when filters leave no visible subseries.\n\nBased on upstream v3.8.0. This change adds no database migration.',
  },
  {
    version: 'v3.8.0-custom.5',
    name: 'Custom revision 5: series selections and nested browsing',
    date: '2026-11-13',
    highlights: [
      {
        icon: 'BookPlus',
        title: 'Choose which series books to request',
        body: 'Eligible books start checked. Uncheck any volumes, or clear the selection and check just the books you want. Choices carry across preview pages. Request selected books uses your choices, and Request all still covers every eligible volume.',
        media: [],
      },
      {
        icon: 'LayoutGrid',
        title: 'Browse nested series in the library',
        body: 'Series Grid follows the order of each book’s saved series memberships, from the first series through each subseries. Each book appears once. Filters determine which books and headings appear, and your full sort orders both sibling groups and books within them.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.5',
    changelogBody:
      '### Custom changes\n\n- Select or exclude individual Hardcover series volumes across preview pages. Availability is checked again for the chosen format before each batch.\n- Show all saved series memberships as nested headings in library Series Grid. Filter matching books first, order sibling groups by their first matching book under the selected sort, and keep Standalone last.\n- In Series Grid, Series sorts by the ordered series names and Series index uses the innermost membership’s position.\n\nBased on upstream v3.8.0. These changes add no database migrations.',
  },
  {
    version: 'v3.8.0-custom.4',
    name: 'Custom revision 4: series search and browsing fixes',
    date: '2026-11-13',
    highlights: [
      {
        icon: 'Search',
        title: 'Series search works with Hardcover',
        body: "Series discovery now uses Hardcover's supported search. Configure Hardcover under Settings > Metadata > Providers, then preview the series and request its released books.",
        media: [],
      },
      {
        icon: 'KeyRound',
        title: 'Catalog-only tokens are accepted',
        body: 'The metadata provider connection test checks catalog access rather than account identity, so a catalog-only Hardcover token can be used. Personal Hardcover Sync keeps its own account connection.',
        media: [],
      },
      {
        icon: 'LayoutGrid',
        title: 'Clearer series browsing',
        body: "Series requests now use the app's shared themed controls and responsive layout, with clearer loading, empty and error states. Books without a series appear under Standalone in Series Grid.",
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.4',
    changelogBody:
      '### Custom changes\n\n- Use Hardcover indexed search for series discovery instead of a filter blocked by its API gateway.\n- Validate the Hardcover metadata provider with read-only catalog operations, allowing catalog-only tokens without changing personal Sync.\n- Use responsive themed controls in the series request picker and label ungrouped Series Grid books Standalone.\n\nBased on upstream v3.8.0. These changes add no database migrations.',
  },
  {
    version: 'v3.8.0-custom.3',
    name: 'Custom revision 3: series, covers and navigation',
    date: '2026-11-13',
    highlights: [
      {
        icon: 'Library',
        title: 'Browse books by series',
        body: 'The library Series Grid groups books under series headings while preserving filters and your chosen sort within each series.',
        media: [],
      },
      {
        icon: 'BookPlus',
        title: 'Request released series books',
        body: 'Search a configured Hardcover catalog, preview availability and request released volumes across its pages. Series names found in book metadata, including Goodreads, can seed the search. Keep the panel open during submission and retry if interrupted.',
        media: [],
      },
      {
        icon: 'Image',
        title: 'More cover choices',
        body: 'The cover search drawer adds source-labelled Hachette UK, Waterstones and Foyles results via DuckDuckGo, plus compatible enabled metadata providers. Coverage varies by source.',
        media: [],
      },
      {
        icon: 'PanelLeft',
        title: 'A simpler sidebar footer',
        body: "Promotional controls have been removed from the footer. Version information, update indicators and What's New remain available.",
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.3',
    changelogBody:
      '### Custom changes\n\n- Add a paginated Series Grid mode to the library.\n- Preview and request released Hardcover series books through the existing request workflow. Hardcover must be enabled and configured. Missing release dates, future books and compilations are excluded; retry an interrupted run while the panel is open.\n- Extend source-labelled cover search with supported bookshops and enabled metadata providers.\n- Simplify the sidebar footer while retaining version and update controls.\n\nBased on upstream v3.8.0. These changes add no database migrations.',
  },
  {
    version: 'v3.8.0-custom.2',
    name: 'Custom revision 2: release notes and automatic image updates',
    date: '2026-11-13',
    highlights: [
      {
        icon: 'Sparkles',
        title: "Our changes in What's New",
        body: 'Custom revisions now appear alongside upstream releases, with an explanation of each change. Our notes are included in the image and remain available when GitHub update checks are disabled or unavailable.',
        media: [],
      },
      {
        icon: 'Bell',
        title: 'Notifications for custom revisions',
        body: "Moving to a newer custom revision now updates the What's New indicator and optional popup. Marking the notes as read remembers the complete custom revision for your account.",
        media: [],
      },
      {
        icon: 'RefreshCw',
        title: 'Follow verified custom images',
        body: 'The latest image tag follows new custom releases after their checks pass. Deployments configured to pull and recreate from latest can follow these updates; exact version tags remain available for pinned deployments.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.2',
    changelogBody:
      "### Custom changes\n\n- Show bundled custom release notes alongside upstream notes.\n- Recognize custom revision upgrades without repeating upstream highlights.\n- Preserve each account's read state and popup preference.\n- Publish the same verified image under its version tag and latest. Older release runs cannot move latest backwards.\n\nBased on upstream v3.8.0. This revision adds no database migrations.",
  },
  {
    version: 'v3.8.0-custom.1',
    name: 'Custom revision 1: first verified custom build',
    date: '2026-11-12',
    highlights: [
      {
        icon: 'Tag',
        title: 'Clearly identified custom builds',
        body: 'The app displays its full custom version so you can distinguish this installation from the upstream release. Upstream update notifications and release highlights continue to follow the installed base version.',
        media: [],
      },
      {
        icon: 'ShieldCheck',
        title: 'Checked before publication',
        body: 'Custom images must pass application checks, API and permission tests, production builds and startup checks before they can be published.',
        media: [],
      },
    ],
    changelogUrl: 'https://github.com/Alpasyon007/bookorbit/tree/v3.8.0-custom.1',
    changelogBody:
      '### Custom changes\n\n- Display explicit custom revision labels.\n- Keep upstream update indicators and release-note filtering working with custom labels.\n- Require successful automated checks before publishing each custom image.\n\nBased on upstream v3.8.0. The custom changes add no database migrations.',
  },
];
