OPTIONAL 3D MODELS FOR COCKPIT RACER
====================================

INSTALLED (Dec 2026): Kenney Car Kit and Nature Kit models (top level, models/Textures/colormap.png), plus subfolders
racing/ (Racing Kit), holiday/ (Holiday Kit), pirate/ (Pirate Kit), factory/ (Factory Kit), forest/ (Mini Forest) and people/ (Blocky Characters),
each with its own Textures folder and LICENSE.txt. models.json maps game kinds to files.
Licences: LICENSE-kenney-car-kit.txt, LICENSE-kenney-nature-kit.txt (CC0).

The game also runs without anything in this folder: it then draws its built-in shapes.
Put free CC0 (public domain) GLB models here and they replace the rival cars and the trees/rocks.

1. Car Kit by Kenney (CC0):  https://kenney.nl/assets/car-kit
   Download, unzip, open the folder "Models/GLB format" and copy these files here:
     sedan-sports.glb   sedan.glb   suv.glb   truck.glb   race.glb   delivery.glb
   If that folder also has a "Textures" folder, copy it here too (so you get models/Textures/colormap.png).

2. Nature Kit by Kenney (CC0):  https://kenney.nl/assets/nature-kit
   Download, unzip, open "Models/GLTF format" (or "GLB format") and copy:
     tree_default.glb   tree_oak.glb   tree_palmTall.glb   tree_pineTallA.glb   rock_largeA.glb   cactus_tall.glb
   Copy its "Textures" folder too if there is one.

The folder should end up like this:
   app/src/main/assets/models/models.json
   app/src/main/assets/models/sedan.glb  (and the other .glb files)
   app/src/main/assets/models/Textures/colormap.png  (only if the kit has it)

Then commit and push: GitHub rebuilds the APK and the web version with the models.
In the game, Settings > Graphics shows how many models were loaded.

Using other models (Quaternius, Poly Pizza, ...):
- Any .glb works. Put it here and change the file name in models.json.
- Cars: the game finds the front from wheel parts named "...front..." and "...back/rear...".
  If a car drives backwards or sideways, write it as {"file": "car.glb", "forward": "-z"}
  (try "+z", "-z", "+x" or "-x"). It is scaled to the game car's length automatically.
- The car's main body colour is repainted to each rival's colour.
- Car types without a model (tuk-tuk, motorbike, classic bug, formula racer) keep the built-in shapes.
- Keep the files small (under about 1 MB each) so phones load them quickly.
