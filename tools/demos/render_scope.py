"""Render a new, continuous camera pass in a generated kidney-meshgen case.
Run this with Blender in background mode. No scene is written into the source case.
"""

import argparse
import json
import math
import sys
from itertools import pairwise
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree

FPS = 30
DURATION = 19
COUNT = FPS * DURATION


def surface():
    material = bpy.data.materials.new("Lumen · pink tissue with capillaries")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.285
    shader.inputs["IOR"].default_value = 1.355
    shader.inputs["Coat Weight"].default_value = 0.26
    shader.inputs["Coat Roughness"].default_value = 0.16
    shader.inputs["Subsurface Weight"].default_value = 0.11
    shader.inputs["Subsurface Radius"].default_value = (0.46, 0.17, 0.1)
    coord = nodes.new("ShaderNodeTexCoord").outputs["Object"]

    def field(scale, detail, distort):
        node = nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Distortion"].default_value = distort
        link(coord, node.inputs["Vector"])
        return node.outputs["Fac"]

    def color(value, stops):
        ramp = nodes.new("ShaderNodeValToRGB")
        elements = ramp.color_ramp.elements
        elements.remove(elements[-1])
        for i, (pos, rgb) in enumerate(stops):
            e = elements[0] if i == 0 else elements.new(pos)
            e.position, e.color = pos, (*rgb, 1.0)
        link(value, ramp.inputs[0])
        return ramp.outputs[0]

    tint = color(
        field(0.22, 4, 0.22),
        [
            (0.18, (0.23, 0.036, 0.04)),
            (0.48, (0.55, 0.164, 0.125)),
            (0.8, (0.80, 0.41, 0.30)),
        ],
    )
    veins = color(
        field(0.49, 2.4, 0.25),
        [
            (0.42, (1, 1, 1)),
            (0.464, (1, 1, 1)),
            (0.472, (0.68, 0.16, 0.23)),
            (0.48, (1, 1, 1)),
            (0.7, (1, 1, 1)),
        ],
    )
    mix = nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    variation = color(
        field(0.56, 3.5, 0.3), [(0.33, (0.05, 0.05, 0.05)), (0.65, (0.62, 0.62, 0.62))]
    )
    link(variation, mix.inputs[0])
    link(tint, mix.inputs[1])
    link(veins, mix.inputs[2])
    link(mix.outputs["Color"], shader.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.31
    bump.inputs["Distance"].default_value = 0.052
    link(field(2.9, 4, 0.12), bump.inputs["Height"])
    link(bump.outputs["Normal"], shader.inputs["Normal"])
    return material


def make_shell(path):
    points, faces = [], []
    for row in path.read_text(encoding="utf-8").splitlines():
        if row.startswith("v "):
            points.append(tuple(map(float, row.split()[1:4])))
        if row.startswith("f "):
            faces.append(tuple(int(n.split("/")[0]) - 1 for n in row.split()[1:]))
    mesh = bpy.data.meshes.new("Lumen · mm")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    # Modulate the surface in millimetres, keeping the centerline topology.
    offsets = []
    for vertex in mesh.vertices:
        x = vertex.co
        folds = 0.18 * noise.noise(x * 0.52) + 0.05 * noise.noise(x * 1.5)
        offsets.append(vertex.normal * folds)
    for v, delta in zip(mesh.vertices, offsets):
        v.co += delta
    for face in mesh.polygons:
        face.use_smooth = True
    mesh.update()
    obj = bpy.data.objects.new("Simulated collecting system", mesh)
    bpy.context.collection.objects.link(obj)
    modifier = obj.modifiers.new("Smooth branch junctions", "SUBSURF")
    modifier.render_levels = 2
    mesh.materials.append(surface())
    return obj


def spline(keys, t):
    """Clamped cubic Hermite interpolation with nonuniform time between poses."""
    i = next((k for k in range(len(keys) - 1) if keys[k + 1][0] >= t), len(keys) - 2)

    def tangent(j):
        if j <= 0 or j >= len(keys) - 1:
            return Vector((0, 0, 0))
        return (keys[j + 1][1] - keys[j - 1][1]) / (keys[j + 1][0] - keys[j - 1][0])

    dt = keys[i + 1][0] - keys[i][0]
    u = min(1, max(0, (t - keys[i][0]) / dt))
    return (
        keys[i][1] * ((1 + 2 * u) * (1 - u) ** 2)
        + tangent(i) * dt * u * (1 - u) ** 2
        + keys[i + 1][1] * u * u * (3 - 2 * u)
        + tangent(i + 1) * dt * u * u * (u - 1)
    )


def periodic_path(keys):
    """Filter the physical path across the loop boundary, before rendering."""
    points = [spline(keys, i / FPS) for i in range(COUNT)]
    sigma = FPS * 0.18
    offsets = range(-math.ceil(4 * sigma), math.ceil(4 * sigma) + 1)
    weights = [math.exp(-0.5 * (k / sigma) ** 2) for k in offsets]
    scale = sum(weights)
    return [
        sum(
            (
                points[(i + k) % COUNT] * w
                for k, w in zip(offsets, weights, strict=True)
            ),
            Vector((0, 0, 0)),
        )
        / scale
        for i in range(COUNT)
    ]


def poses(case):
    """Look ahead through the fork, then withdraw without flipping the scope."""
    data = json.loads((case / "centerline_graph.json").read_text(encoding="utf-8"))
    n = {p["id"]: Vector(p["position_mm"]) for p in data["nodes"]}
    entry, center, upper = n["upj"], n["pelvis_center"], n["outlet_upper"]
    a, b = n["calyx_upper_anterior_neck"], n["calyx_upper_posterior_neck"]
    positions = [
        (0, entry.lerp(center, 0.06)),
        (2.8, entry.lerp(center, 0.8)),
        (4.8, center.lerp(upper, 0.62)),
        (6.1, upper),
        (8.2, upper.lerp(a, 0.59)),
        (9.6, upper.lerp(a, 0.72)),
        (11.7, upper.lerp(a, 0.12)),
        (13, upper.lerp(center, 0.16)),
        (14.6, upper.lerp(center, 0.70)),
        (16.2, center.lerp(entry, 0.27)),
        (17.9, center.lerp(entry, 0.80)),
        (DURATION, entry.lerp(center, 0.06)),
    ]
    targets = [
        (0, center.lerp(upper, 0.22)),
        (2.5, upper.lerp(n["outlet_top"], 0.4)),
        (4.8, upper.lerp(a.lerp(b, 0.5), 0.5)),
        (6.1, a.lerp(b, 0.35)),
        (7.2, a),
        (9.6, n["calyx_upper_anterior_cup"]),
        (11.6, a.lerp(b, 0.34)),
        (13.4, b),
        (15, upper.lerp(b, 0.48)),
        (16.3, upper.lerp(n["outlet_top"], 0.35)),
        (DURATION, center.lerp(upper, 0.22)),
    ]
    route, aim = periodic_path(positions), periodic_path(targets)
    up = Vector((0, 1, 0))
    frames = []
    for i in range(COUNT + 1):
        p = route[i % COUNT]
        forward = (aim[i % COUNT] - p).normalized()
        right = forward.cross(up).normalized()
        up = right.cross(forward).normalized()
        rotation = Matrix((right, up, -forward)).transposed().to_quaternion()
        frames.append((p, rotation))

    # Transporting the camera up vector through a closed 3-D path can return
    # with a different roll. Distribute the correction across the full pass.
    first_up = frames[0][1] @ Vector((0, 1, 0))
    roll = math.atan2(forward.dot(up.cross(first_up)), up.dot(first_up))
    loop = [
        (p, q @ Quaternion((0, 0, -1), roll * i / COUNT))
        for i, (p, q) in enumerate(frames)
    ]
    if turn(loop[0][1], loop[-1][1]) > 1e-5:
        raise ValueError("Loop must return to its opening orientation.")
    return loop[:-1]  # No duplicate frame at the join.


def turn(a, b):
    q = a.conjugated() @ b
    return 2 * math.atan2(math.hypot(q.x, q.y, q.z), abs(q.w))


def scene_for(case, quality):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if any(d[0] == "OPTIX" for d in prefs.get_device_types(bpy.context)):
        prefs.compute_device_type = "OPTIX"
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        if any(d.use for d in prefs.devices):
            scene.cycles.device = "GPU"
    scene.render.resolution_x, scene.render.resolution_y = 576, 432
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.fps = FPS
    scene.render.use_persistent_data = True
    scene.cycles.samples = quality
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.sample_clamp_indirect = 2
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    wall = make_shell(case / "lumen_inner.obj")
    camera = bpy.data.cameras.new("Flexible scope")
    camera.lens = 13.5
    camera.sensor_width = 36
    camera.clip_start = 0.08
    camera.clip_end = 90
    rig = bpy.data.objects.new("Tip", camera)
    rig.rotation_mode = "QUATERNION"
    scene.collection.objects.link(rig)
    scene.camera = rig
    for index, x in enumerate((-0.58, 0.58)):
        led = bpy.data.lights.new("Light guide", "POINT")
        # The mesh uses millimetres as scene units, so these are render units.
        led.energy = 440 if index else 560
        led.shadow_soft_size = 0.34
        led.color = (1.0, 0.93, 0.88)
        lamp = bpy.data.objects.new("Lamp", led)
        scene.collection.objects.link(lamp)
        lamp.parent = rig
        lamp.location = (x, 0.18, -0.075)
    return scene, rig, wall


def render(args):
    if args.plan:
        plan = json.loads(args.plan.read_text(encoding="utf-8"))
        if plan.get("units") != "millimeters" or plan.get("subsampled"):
            raise ValueError("Use a native, full-rate plan in mm without --max-frames.")
        fps = float(plan["fps"])
        frames = []
        for i, pose in enumerate(plan["frames"]):
            if abs(pose["time_s"] - i / fps) > 1e-4:
                raise ValueError("Non-uniform timestamps in camera plan.")
            transform = Matrix(pose["cam2world_opengl"])
            frames.append((transform.to_translation(), transform.to_quaternion()))
        fov = math.radians(float(plan["fov_degrees"]))
    else:
        frames = poses(args.case)
        fps = FPS
        fov = None
    if len(frames) < 2:
        raise ValueError("At least two poses are needed.")
    path = frames if args.plan else frames + frames[:1]
    max_step = max((p - q).length for (p, _), (q, _) in pairwise(path))
    max_turn = max(turn(x, y) for (_, x), (_, y) in pairwise(path))
    if not args.plan:
        gap = (frames[0][0] - frames[-1][0]).length
        angle = math.degrees(turn(frames[-1][1], frames[0][1]))
        print(f"Loop step {gap:.5f} mm, turn {angle:.5f} degrees")
    print(
        f"Peak travel {max_step * fps:.2f} mm/s, turn {math.degrees(max_turn) * fps:.2f} deg/s"
    )
    args.out.mkdir(parents=True, exist_ok=True)
    scene, rig, wall = scene_for(args.case, args.samples)
    if fov is not None:
        rig.data.angle = fov
    scene.render.fps = round(fps)
    scene.render.fps_base = round(fps) / fps
    tree = BVHTree.FromObject(wall, bpy.context.evaluated_depsgraph_get())
    clearance = [tree.find_nearest(p)[3] for p, _ in frames]
    print(
        f"Minimum clearance from the camera center to the smoothed wall: {min(clearance):.2f} mm"
    )
    if min(clearance) < args.clearance:
        raise ValueError("Path comes too close to the wall.")
    # Simulate slow light compensation as the tip enters the narrower branch.
    lamps = [(lamp.data, lamp.data.energy) for lamp in rig.children]
    smoothing = max(1, round(0.6 * fps))
    for i in args.frames or range(len(frames)):
        output = args.out / f"scope_{i:04}.png"
        if output.exists() and not args.frames:
            continue
        rig.location, rig.rotation_quaternion = frames[i]
        if args.plan:
            neighborhood = clearance[max(0, i - smoothing) : i + smoothing + 1]
            elapsed = i / fps
        else:
            neighborhood = [
                clearance[j % len(frames)]
                for j in range(i - smoothing, i + smoothing + 1)
            ]
            elapsed = min(i, len(frames) - i) / fps
        gain = min(1.6, (sum(neighborhood) / len(neighborhood) / 3.8) ** 1.3)
        gain *= 1 + 1.1 * math.exp(-((elapsed / 1.75) ** 2))
        for lamp, energy in lamps:
            lamp.energy = energy * gain
        scene.render.filepath = str(output)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("case", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument(
        "--plan",
        type=Path,
        help="Full-rate camera_poses.json exported by kidney-meshgen.",
    )
    parser.add_argument(
        "--clearance",
        type=float,
        default=1.05,
        help="Required distance from the lens center to the rendered wall, in mm.",
    )
    parser.add_argument("--samples", type=int, default=12)
    parser.add_argument("--frames", type=int, nargs="*")
    render(parser.parse_args(sys.argv[sys.argv.index("--") + 1 :]))
