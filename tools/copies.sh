#!/bin/sh
# Each add-on is installed on its own, so what several of them need lies in each. The first of a line is the one to edit.
# usage: tools/copies.sh          copies it over the others
#        tools/copies.sh --check  only says which differ (tests/copies.test.mjs)
set -eu
cd "$(dirname -- "$0")/../extensions"
bad=0
while read -r first others; do
    for other in $others; do
        cmp -s "$first" "$other" && continue
        if [ "${1-}" = --check ]; then echo "$other is not $first"; bad=1; else cp "$first" "$other"; echo "$other"; fi
    done
done <<LIST
parasite@local/shader.js blobbar@local/shader.js deskwidgets@local/dashboard/shader.js lockrice@local/shader.js notchlaunch@local/shader.js ../greeter/lockrice-greeter@local/shader.js
blobbar@local/strength.js deskwidgets@local/strength.js lockrice@local/strength.js notchlaunch@local/strength.js
parasite@local/spring.js blobbar@local/spring.js deskpods@local/spring.js deskwidgets@local/dashboard/spring.js lockrice@local/spring.js notchlaunch@local/spring.js ../greeter/lockrice-greeter@local/spring.js
parasite@local/goo.js deskwidgets@local/dashboard/goo.js
parasite@local/growth.js deskwidgets@local/dashboard/growth.js
lockrice@local/goo.js ../greeter/lockrice-greeter@local/goo.js
goocat@local/signals.js deskwidgets@local/signals.js
islehome@local/signals.js codepulse@local/signals.js
islehome@local/sky.js deskwidgets@local/widgets/weather/sky.js lockrice@local/sky.js ../greeter/lockrice-greeter@local/sky.js
islehome@local/forecast.js deskwidgets@local/widgets/weather/forecast.js
lockrice@local/dress.js ../greeter/lockrice-greeter@local/dress.js
lockrice@local/bot/bot.js ../greeter/lockrice-greeter@local/bot/bot.js
lockrice@local/bot/botMascots.js ../greeter/lockrice-greeter@local/bot/botMascots.js
lockrice@local/bot/face.js ../greeter/lockrice-greeter@local/bot/face.js
LIST
exit "$bad"
