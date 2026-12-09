Car Games - Android app (Park It, Obstacle Run, Globe Racer, Cockpit Racer)

Build the APK:
1. Open this folder in Android Studio (File > Open > CarGames).
2. Let it sync (it downloads Gradle and the Android plugin the first time).
3. Build > Build App Bundle(s) / APK(s) > Build APK(s).
4. The APK is at app/build/outputs/apk/debug/app-debug.apk - copy it to your phone and install
   (allow "Install unknown apps" for your file manager when asked).

Command line instead: install Gradle 8.7+ and the Android SDK, then run "gradle assembleDebug" here.

The games are plain HTML files in app/src/main/assets. Replace them with newer versions and rebuild.
Press the phone's back button in a game to return to the menu.

No Android Studio? Let GitHub build it:
1. Create a new GitHub repository and upload everything inside this CarGames folder (keep the .github folder).
2. GitHub builds automatically. Open the Actions tab, click the latest "Build APK" run (about 3-5 minutes).
3. Download "CarGames-apk" at the bottom of the run page, unzip it, and install app-debug.apk on your phone.

iPhone (web app):
The games are also published at https://nuwankirillawala.github.io/CarGames/ on every push to main.
Open that link in Safari, tap Share > Add to Home Screen. It opens full screen like an app and works offline
after the first visit. In a game, tap "All games" in the game's menu to return to the game list.

Multiplayer (Globe Racer and Cockpit Racer):
1. Everyone opens Globe Racer or Cockpit Racer and taps "Multiplayer: race friends". Phones need internet.
2. One person taps "Host a race" and shares the 4-letter code.
3. Friends type the code and tap Join. Android and iPhone, and both racers, can race together (up to 4).
4. The host picks a track and taps Start race. After the race, everyone goes back to the lobby for the next one.
