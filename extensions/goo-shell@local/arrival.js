// Which one thing to show by itself after logging in, if any. Never two.
import {isNewer} from './versions.js';
import {newsSince} from './whatsnew.js';

/** `login` is false when it is only the lock screen that was left. */
export function arrival({firstRun, tourDue, login, seen, running, sheetSeen}) {
    if (firstRun)
        return 'welcome';
    if (tourDue)
        return 'tour';
    if (login && (!seen || isNewer(running, seen)) && newsSince(seen, running).length)
        return 'news';
    return sheetSeen ? null : 'sheet';
}
