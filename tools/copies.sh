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
parasite@local/shader.js blobbar@local/shader.js islehome@local/shader.js deskwidgets@local/dashboard/shader.js lockrice@local/shader.js notchlaunch@local/shader.js ../greeter/lockrice-greeter@local/shader.js goo-shell@local/tools/shader.js
parasite@local/tone.js blobbar@local/tone.js islehome@local/tone.js deskwidgets@local/dashboard/tone.js lockrice@local/tone.js notchlaunch@local/tone.js ../greeter/lockrice-greeter@local/tone.js goo-shell@local/tools/tone.js barstats@local/tone.js barstyles@local/tone.js codepulse@local/tone.js goocat@local/tone.js deskpods@local/tone.js
parasite@local/flip.js blobbar@local/flip.js islehome@local/flip.js deskwidgets@local/dashboard/flip.js lockrice@local/flip.js notchlaunch@local/flip.js ../greeter/lockrice-greeter@local/flip.js goo-shell@local/tools/flip.js barstats@local/flip.js barstyles@local/flip.js codepulse@local/flip.js goocat@local/flip.js deskpods@local/flip.js
blobbar@local/strength.js deskwidgets@local/strength.js lockrice@local/strength.js notchlaunch@local/strength.js islehome@local/strength.js
parasite@local/spring.js blobbar@local/spring.js islehome@local/spring.js deskpods@local/spring.js deskwidgets@local/dashboard/spring.js lockrice@local/spring.js notchlaunch@local/spring.js ../greeter/lockrice-greeter@local/spring.js
parasite@local/goo.js deskwidgets@local/dashboard/goo.js
parasite@local/growth.js deskwidgets@local/dashboard/growth.js
lockrice@local/goo.js ../greeter/lockrice-greeter@local/goo.js
goocat@local/signals.js deskwidgets@local/signals.js
islehome@local/signals.js codepulse@local/signals.js
deskpods@local/wears.js blobbar@local/wears.js barstats@local/wears.js parasite@local/wears.js
parasite@local/paint.js blobbar@local/paint.js
deskwidgets@local/looks/skins.js goo-shell@local/tools/skins.js
islehome@local/sky.js deskwidgets@local/widgets/weather/sky.js lockrice@local/sky.js ../greeter/lockrice-greeter@local/sky.js
islehome@local/forecast.js deskwidgets@local/widgets/weather/forecast.js
parasite@local/venom/look.js lockrice@local/venom/look.js ../greeter/lockrice-greeter@local/venom/look.js
parasite@local/venom/flesh.js lockrice@local/venom/flesh.js ../greeter/lockrice-greeter@local/venom/flesh.js
parasite@local/venom/strand.js lockrice@local/venom/strand.js ../greeter/lockrice-greeter@local/venom/strand.js
parasite@local/venom/web.js lockrice@local/venom/web.js ../greeter/lockrice-greeter@local/venom/web.js
parasite@local/venom/sky.js lockrice@local/venom/sky.js ../greeter/lockrice-greeter@local/venom/sky.js
parasite@local/venom/apps.js lockrice@local/venom/apps.js ../greeter/lockrice-greeter@local/venom/apps.js
parasite@local/venom/apps-look.js lockrice@local/venom/apps-look.js ../greeter/lockrice-greeter@local/venom/apps-look.js
parasite@local/venom/spill.js lockrice@local/venom/spill.js ../greeter/lockrice-greeter@local/venom/spill.js
parasite@local/venom/spill-look.js lockrice@local/venom/spill-look.js ../greeter/lockrice-greeter@local/venom/spill-look.js
lockrice@local/webbed.js ../greeter/lockrice-greeter@local/webbed.js
lockrice@local/dress.js ../greeter/lockrice-greeter@local/dress.js
lockrice@local/bot/bot.js ../greeter/lockrice-greeter@local/bot/bot.js
lockrice@local/bot/botMascots.js ../greeter/lockrice-greeter@local/bot/botMascots.js
lockrice@local/bot/face.js ../greeter/lockrice-greeter@local/bot/face.js
LIST
exit "$bad"
