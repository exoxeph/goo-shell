// SPDX-License-Identifier: GPL-3.0-or-later
import {starter, provider, text} from '../../host/starter.js';

export function create(context) {
    return starter(context, ctx => {
        const {body, clear, empty, small, large, settings, guard, face} = ctx;
        const repo = settings.repository.trim().toLowerCase();
        const matches = item => !repo || item.repo.toLowerCase() === repo;
        provider(ctx, 'codepulse@local', source => {
            if (!source?.watchReviews)
                return empty('Enable Codepulse');
            return source.watchReviews(guard(data => {
                if (!data)
                    return empty('Sign in to Codepulse');
                const reviews = data.reviews.filter(matches);
                const failures = data.failures.filter(matches);
                if (face) {
                    clear();
                    return face(ctx, {reviews, failures, days: data.days, error: data.error});
                }
                if (!reviews.length && !failures.length)
                    return empty(data.error ? 'GitHub unavailable' : 'No reviews or failed builds');
                clear();
                if (small) {
                    text(body, String(reviews.length + failures.length), 'dw-figure');
                    text(body, 'Needs attention');
                    return;
                }
                text(body, reviews.length + ' reviews requested', 'dw-strong');
                text(body, failures.length + ' failed builds');
                if (large) {
                    for (const item of [...reviews, ...failures].slice(0, 5))
                        text(body, item.repo + ' · ' + item.title);
                }
            }));
        });
    });
}
