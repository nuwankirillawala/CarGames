CUSTOM LOW-POLY VEHICLES
========================

  classic_bug                 4516 triangles   round-roof classic car (no badges)
  motorbike                   1048 triangles
  motorbike_with_driver       1264 triangles   + helmeted rider
  three_wheeler               3064 triangles   tuk-tuk
  three_wheeler_with_driver   3304 triangles   + seated driver

FOLDERS
  GLB/       Use these first: one file per vehicle, with materials, wheel nodes and driver node.
             Works in Godot, Unity (with glTFast or UnityGLTF), Unreal (glTF importer),
             Blender and three.js / Babylon.js.
  OBJ/       .obj + .mtl for tools without glTF support. Keep each .obj next to its .mtl.
             OBJ holds the shapes only, with no wheel or driver nodes.
  Previews/  Rendered preview images.
  Source/    The Python generator scripts (needs: pip install trimesh numpy).
             Run:  python3 make_vehicles.py && python3 make_drivers.py
             Change colours in the PALETTE dictionaries and re-run to get recoloured versions.

SCALE AND ORIENTATION
  Y is up; the front faces +Z; the wheels touch y = 0; the model is centred on x = 0.
  About 1 unit = 1 metre at game scale (the car is about 2.1 units long).
  If your engine treats -Z as forward (e.g. Godot), rotate the model 180 degrees on Y.

NODES (GLB only)
  Wheels: each wheel is its own node, with its origin on the axle.
    classic_bug    : wheel_front_l, wheel_front_r, wheel_rear_l, wheel_rear_r
    motorbike      : wheel_front, wheel_rear
    three_wheeler  : wheel_front, wheel_rear_l, wheel_rear_r
    To roll:  wheel.rotation.x += speed * delta / wheel_radius
    To steer: rotate the front wheel node(s) around Y.
  Driver: in the *_with_driver files, the whole figure sits under one node named
    "driver", with its origin at the hips. Hide or show that node to remove or add
    the driver at runtime, so you can ship only the *_with_driver files if you like.
    The driver is posed but not rigged; it moves with the vehicle as one piece.

MATERIALS
  Every part has its own named material (body, windows, tyre, chrome, driver_torso, ...),
  so you can recolour parts in the engine. Plain base colours, no textures.
  The tuk-tuk glass is see-through (alpha blend; opacity 0.35 in GLB, "d 0.35" in OBJ).
