from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import tempfile
import threading
from datetime import datetime
from pathlib import Path
import tomllib

import webview
from PIL import Image, ImageOps

from luma.presets import PRESETS
from luma.processor import process_image


SUPPORTED_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
}


def get_pictures_folder() -> Path:
    home = Path.home()

    if sys.platform == "win32":
        pictures = (
            Path(os.environ.get("USERPROFILE", str(home)))
            / "Pictures"
        )
    else:
        pictures = home / "Pictures"

    return pictures if pictures.exists() else home


def get_settings_folder() -> Path:
    home = Path.home()

    if sys.platform == "win32":
        app_data = os.environ.get("APPDATA")

        return (
            Path(app_data) / "Luma"
            if app_data
            else home / "AppData" / "Roaming" / "Luma"
        )

    if sys.platform == "darwin":
        return home / "Library" / "Application Support" / "Luma"

    return home / ".config" / "luma"


def display_name(name: str) -> str:
    return (
        name
        .replace("-", " ")
        .replace("_", " ")
        .title()
    )


def slugify_name(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", str(name).strip().lower()).strip("_")
    return cleaned or "custom"


class LumaAPI:

    def __init__(self):
        self.window = None

        pictures = get_pictures_folder()

        self.luma_root = pictures / "Luma"

        self.default_input_folder = (
            self.luma_root / "Luma_Input"
        )

        self.output_folder = (
            self.luma_root / "Luma_Output"
        )

        self.luma_root.mkdir(parents=True, exist_ok=True)
        self.default_input_folder.mkdir(parents=True, exist_ok=True)
        self.output_folder.mkdir(parents=True, exist_ok=True)

        # Stored outside the GitHub repo so updates never wipe user presets
        self.user_presets_file = self.luma_root / "user_presets.json"
        self.user_data = self._load_user_presets()

        self.input_folder = self._load_saved_input_folder()

        if not self.input_folder.exists():
            self.input_folder = self.default_input_folder
            self.input_folder.mkdir(parents=True, exist_ok=True)

        self.photo_paths: list[Path] = []
        self.selected_photo_index = 0
        self.selected_preset_name: str | None = None
        self.last_output_folder: Path | None = None
        self.processing = False

        self.processing_status = {
            "processing": False,
            "progress": 0.0,
            "current": 0,
            "total": 0,
            "status": "Ready",
            "successful": 0,
            "failed": 0,
            "output_folder": None,
        }

        self.preview_directory = Path(
            tempfile.mkdtemp(prefix="luma_preview_")
        )

        self.preview_token = 0

    # ---------------------------------------------------------
    # User Presets Persistence (~/Pictures/Luma/user_presets.json)
    # ---------------------------------------------------------

    def get_version(self) -> str:
        return get_app_version()

    def _load_user_presets(self) -> dict:
        default_data = {"folders": [], "presets": {}}
        if not self.user_presets_file.exists():
            return default_data

        try:
            with self.user_presets_file.open("r", encoding="utf-8") as file:
                data = json.load(file)
            if not isinstance(data, dict):
                return default_data
            folders = data.get("folders", [])
            presets = data.get("presets", {})
            return {
                "folders": list(folders) if isinstance(folders, list) else [],
                "presets": dict(presets) if isinstance(presets, dict) else {},
            }
        except (OSError, json.JSONDecodeError, TypeError):
            return default_data

    def _save_user_presets(self) -> None:
        self.luma_root.mkdir(parents=True, exist_ok=True)
        tmp_path = self.user_presets_file.with_suffix(".tmp")
        with tmp_path.open("w", encoding="utf-8") as file:
            json.dump(self.user_data, file, indent=2)
        tmp_path.replace(self.user_presets_file)

    def _all_presets_map(self) -> dict[str, dict]:
        merged = {}
        for preset in PRESETS.values():
            merged[preset.name] = {
                "name": preset.name,
                "display_name": display_name(preset.name),
                "category": preset.category,
                "settings": dict(preset.settings),
                "is_user": False,
            }
        for key, item in self.user_data.get("presets", {}).items():
            merged[key] = {
                "name": key,
                "display_name": item.get("display_name") or display_name(key),
                "category": item.get("folder") or "Custom",
                "settings": dict(item.get("settings", {})),
                "is_user": True,
            }
        return merged

    def _build_presets_payload(self) -> dict:
        all_map = self._all_presets_map()
        builtin_categories = sorted(
            {p["category"] for p in all_map.values() if not p["is_user"]}
        )
        user_folders = list(self.user_data.get("folders", []))
        categories = builtin_categories + [
            f for f in user_folders if f not in builtin_categories
        ]

        preset_data: dict[str, list[dict]] = {cat: [] for cat in categories}
        for item in all_map.values():
            cat = item["category"]
            if cat not in preset_data:
                preset_data[cat] = []
                categories.append(cat)
            preset_data[cat].append({
                "name": item["name"],
                "display_name": item["display_name"],
                "category": cat,
                "is_user": item["is_user"],
            })

        return {
            "categories": categories,
            "presets": preset_data,
            "user_folders": user_folders,
            "user_presets_path": str(self.user_presets_file),
            "user_presets": [
                {
                    "name": k,
                    "display_name": v.get("display_name", k),
                    "folder": v.get("folder", ""),
                    "settings": v.get("settings", {}),
                }
                for k, v in self.user_data.get("presets", {}).items()
            ],
        }

    def get_user_presets_state(self):
        return self._build_presets_payload()

    def create_user_folder(self, folder_name: str):
        cleaned = str(folder_name or "").strip()
        if not cleaned:
            return {"success": False, "error": "Please enter a folder name."}

        if any(f.lower() == cleaned.lower() for f in self.user_data["folders"]):
            return {"success": False, "error": f'Folder "{cleaned}" already exists.'}

        # Prevent colliding with built-in category names
        builtin_cats = {p.category.lower() for p in PRESETS.values()}
        if cleaned.lower() in builtin_cats:
            return {"success": False, "error": "Choose a name that differs from a built-in category."}

        self.user_data["folders"].append(cleaned)
        self._save_user_presets()
        return {"success": True, "folder": cleaned, **self._build_presets_payload()}

    def delete_user_folder(self, folder_name: str):
        target = str(folder_name or "").strip()
        if target not in self.user_data["folders"]:
            return {"success": False, "error": "Folder not found."}

        self.user_data["folders"] = [
            f for f in self.user_data["folders"] if f != target
        ]
        # Remove presets inside that folder
        to_delete = [
            k for k, v in self.user_data["presets"].items()
            if v.get("folder") == target
        ]
        for key in to_delete:
            del self.user_data["presets"][key]
            if self.selected_preset_name == key:
                self.selected_preset_name = None

        self._save_user_presets()
        return {"success": True, **self._build_presets_payload()}

    def save_user_preset(self, display: str, folder_name: str, adjustments: dict):
        cleaned_name = str(display or "").strip()
        cleaned_folder = str(folder_name or "").strip()

        if not cleaned_name:
            return {"success": False, "error": "Please enter a preset name."}
        if not cleaned_folder or cleaned_folder not in self.user_data["folders"]:
            return {
                "success": False,
                "error": "Presets can only be saved inside a user-made folder.",
            }

        try:
            _, settings = self._build_manual_settings_from_dict(adjustments)
        except Exception as error:
            return {"success": False, "error": str(error)}

        base_key = f"user_{slugify_name(cleaned_name)}"
        key = base_key
        counter = 2
        existing = self.user_data["presets"]
        # Overwrite if the exact same display name already exists in the same folder
        for k, v in existing.items():
            if v.get("folder") == cleaned_folder and v.get("display_name", "").lower() == cleaned_name.lower():
                key = k
                break
        else:
            while key in existing or key in PRESETS:
                key = f"{base_key}_{counter}"
                counter += 1

        self.user_data["presets"][key] = {
            "display_name": cleaned_name,
            "folder": cleaned_folder,
            "settings": settings,
            "updated_at": datetime.now().isoformat(timespec="seconds"),
        }
        self._save_user_presets()
        self.selected_preset_name = key

        return {
            "success": True,
            "preset_name": key,
            **self._build_presets_payload(),
        }

    def move_user_preset(self, preset_name: str, target_folder: str):
        key = str(preset_name or "").strip()
        folder = str(target_folder or "").strip()

        if key not in self.user_data["presets"]:
            return {"success": False, "error": "Preset not found."}
        if folder not in self.user_data["folders"]:
            return {"success": False, "error": "Target folder not found."}

        self.user_data["presets"][key]["folder"] = folder
        self._save_user_presets()
        return {"success": True, **self._build_presets_payload()}

    def delete_user_preset(self, preset_name: str):
        key = str(preset_name or "").strip()
        if key not in self.user_data["presets"]:
            return {"success": False, "error": "Preset not found."}

        del self.user_data["presets"][key]
        if self.selected_preset_name == key:
            self.selected_preset_name = None

        self._save_user_presets()
        return {"success": True, **self._build_presets_payload()}

    def rename_user_folder(self, old_name: str, new_name: str):
        old_n = str(old_name or "").strip()
        new_n = str(new_name or "").strip()
        if old_n not in self.user_data["folders"]:
            return {"success": False, "error": "Folder not found."}
        if not new_n:
            return {"success": False, "error": "Please enter a new folder name."}
        if new_n != old_n and any(f.lower() == new_n.lower() for f in self.user_data["folders"]):
            return {"success": False, "error": f'Folder "{new_n}" already exists.'}

        self.user_data["folders"] = [
            new_n if f == old_n else f for f in self.user_data["folders"]
        ]
        for v in self.user_data["presets"].values():
            if v.get("folder") == old_n:
                v["folder"] = new_n

        self._save_user_presets()
        return {"success": True, **self._build_presets_payload()}

    # ---------------------------------------------------------
    # Settings
    # ---------------------------------------------------------

    @property
    def settings_file(self) -> Path:
        return get_settings_folder() / "settings.json"

    def _sanitize_name(self, name: str | None) -> str:
        if not name:
            return ""
        return re.sub(r'[<>:"/\\|?*]', "", name).strip()

    def select_output_folder(self):
        if self.window is None:
            return None

        start_dir = (
            self.last_output_folder
            if (self.last_output_folder and self.last_output_folder.exists())
            else self.output_folder
        )

        result = self.window.create_file_dialog(
            webview.FOLDER_DIALOG,
            directory=str(start_dir),
        )

        if not result:
            return None

        folder = Path(result[0]).expanduser().resolve()
        folder.mkdir(parents=True, exist_ok=True)
        return str(folder)

    def _load_saved_input_folder(self) -> Path:
        try:
            if not self.settings_file.exists():
                return self.default_input_folder

            with self.settings_file.open("r", encoding="utf-8") as file:
                settings = json.load(file)

            saved_folder = settings.get("input_folder")
            if saved_folder:
                return Path(saved_folder).expanduser()
        except (OSError, json.JSONDecodeError, TypeError):
            pass

        return self.default_input_folder

    def _save_input_folder(self):
        try:
            self.settings_file.parent.mkdir(parents=True, exist_ok=True)
            with self.settings_file.open("w", encoding="utf-8") as file:
                json.dump({"input_folder": str(self.input_folder)}, file, indent=4)
        except OSError:
            pass

    # ---------------------------------------------------------
    # File helpers
    # ---------------------------------------------------------

    def _find_images_in_folder(self, folder: Path) -> list[Path]:
        if not folder.exists():
            return []
        return sorted(
            path
            for path in folder.rglob("*")
            if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS
        )

    def _image_to_uri(self, path: Path) -> str:
        return path.resolve().as_uri()

    # ---------------------------------------------------------
    # Initial state
    # ---------------------------------------------------------

    def get_initial_state(self):
        self.sync_input_folder()
        payload = self._build_presets_payload()

        if payload["categories"] and not self.selected_preset_name:
            first_cat = payload["categories"][0]
            if payload["presets"].get(first_cat):
                self.selected_preset_name = payload["presets"][first_cat][0]["name"]

        return {
            "input_folder": {
                "name": self.input_folder.name,
                "path": str(self.input_folder),
            },
            "output_folder": str(self.output_folder),
            "photos": [
                {
                    "path": str(path),
                    "uri": self._image_to_uri(path),
                    "name": path.name,
                }
                for path in self.photo_paths
            ],
            "selected_index": self.selected_photo_index,
            **payload,
            "selected_preset": self.selected_preset_name,
            "processing": self.processing_status,
        }

    # ---------------------------------------------------------
    # Folder / photos
    # ---------------------------------------------------------

    def get_folder_images(self):
        images = self._find_images_in_folder(self.input_folder)
        return [
            {
                "path": str(path),
                "uri": self._image_to_uri(path),
                "name": path.name,
            }
            for path in images
        ]

    def sync_input_folder(self):
        folder_images = self._find_images_in_folder(self.input_folder)
        existing_external = []

        for path in self.photo_paths:
            try:
                resolved = path.resolve()
                inside_folder = resolved.is_relative_to(self.input_folder.resolve())
            except (OSError, ValueError):
                inside_folder = False

            if not inside_folder and path.exists():
                existing_external.append(path)

        self.photo_paths = folder_images + existing_external

        if self.photo_paths:
            if self.selected_photo_index >= len(self.photo_paths):
                self.selected_photo_index = 0
        else:
            self.selected_photo_index = 0

        return self.get_folder_images()

    def select_folder(self):
        if self.window is None:
            return None

        result = self.window.create_file_dialog(
            webview.FOLDER_DIALOG,
            directory=str(self.input_folder),
        )
        if not result:
            return None

        folder = Path(result[0]).expanduser().resolve()
        folder.mkdir(parents=True, exist_ok=True)
        self.input_folder = folder
        self._save_input_folder()
        self.photo_paths = []
        self.selected_photo_index = 0
        self.sync_input_folder()

        return {
            "name": self.input_folder.name,
            "path": str(self.input_folder),
            "photos": self.get_folder_images(),
        }

    def select_images(self):
        if self.window is None:
            return []

        result = self.window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=True,
            file_types=(
                "Images (*.jpg;*.jpeg;*.png;*.webp)",
                "JPEG (*.jpg;*.jpeg)",
                "PNG (*.png)",
                "WebP (*.webp)",
            ),
        )
        if not result:
            return []

        added = []
        for raw_path in result:
            path = Path(raw_path).expanduser().resolve()
            if (
                path.is_file()
                and path.suffix.lower() in SUPPORTED_EXTENSIONS
                and path not in self.photo_paths
            ):
                self.photo_paths.append(path)
                added.append(path)

        if added and len(self.photo_paths) == len(added):
            self.selected_photo_index = 0

        return self.get_photo_state()

    def add_dropped_paths(self, paths):
        added = []
        for raw_path in paths:
            path = Path(raw_path).expanduser()
            candidates = self._find_images_in_folder(path) if path.is_dir() else [path]
            for candidate in candidates:
                try:
                    candidate = candidate.resolve()
                except OSError:
                    continue
                if (
                    candidate.is_file()
                    and candidate.suffix.lower() in SUPPORTED_EXTENSIONS
                    and candidate not in self.photo_paths
                ):
                    self.photo_paths.append(candidate)
                    added.append(candidate)

        if added and len(self.photo_paths) == len(added):
            self.selected_photo_index = 0

        return self.get_photo_state()

    def get_photo_state(self):
        return {
            "photos": [
                {
                    "path": str(path),
                    "uri": self._image_to_uri(path),
                    "name": path.name,
                }
                for path in self.photo_paths
            ],
            "selected_index": self.selected_photo_index,
        }

    def select_photo(self, index):
        if not self.photo_paths:
            return self.get_photo_state()
        index = max(0, min(len(self.photo_paths) - 1, int(index)))
        self.selected_photo_index = index
        return self.get_photo_state()

    def clear_photos(self):
        if self.processing:
            return self.get_photo_state()
        self.photo_paths.clear()
        self.selected_photo_index = 0
        return self.get_photo_state()

    # ---------------------------------------------------------
    # Presets
    # ---------------------------------------------------------

    def get_presets(self):
        payload = self._build_presets_payload()
        return {**payload, "selected": self.selected_preset_name}

    def select_preset(self, preset_name):
        preset = self._all_presets_map().get(preset_name)
        if preset is None:
            return {"success": False, "error": "Preset not found."}

        self.selected_preset_name = preset["name"]
        return {
            "success": True,
            "preset": {
                "name": preset["name"],
                "display_name": preset["display_name"],
                "category": preset["category"],
                "is_user": preset["is_user"],
            },
        }

    # ---------------------------------------------------------
    # Preview
    # ---------------------------------------------------------

    def generate_preview(self):
        if not self.photo_paths:
            return {"success": False, "error": "No photos selected."}

        if self.selected_photo_index >= len(self.photo_paths):
            self.selected_photo_index = 0

        if not self.selected_preset_name:
            return {"success": False, "error": "No preset selected."}

        preset = self._all_presets_map().get(self.selected_preset_name)
        if preset is None:
            return {"success": False, "error": "Preset not found."}

        input_path = self.photo_paths[self.selected_photo_index]
        self.preview_token += 1
        token = self.preview_token
        output_path = self.preview_directory / f"preview_{token}.jpg"

        try:
            process_image(input_path, output_path, preset["settings"])
            with Image.open(output_path) as image:
                image = ImageOps.exif_transpose(image).convert("RGB")
                image.save(output_path, "JPEG", quality=92)

            return {
                "success": True,
                "token": token,
                "before": self._image_to_uri(input_path),
                "after": self._image_to_uri(output_path),
            }
        except Exception as error:
            return {"success": False, "error": str(error)}

    # ---------------------------------------------------------
    # Processing
    # ---------------------------------------------------------

    def _create_output_folder(
        self,
        count: int,
        preset_name: str,
        custom_output_dir: str | None = None,
        custom_folder_name: str | None = None,
        preset_subfolder: str | None = None,
    ) -> Path:
        base_dir = (
            Path(custom_output_dir).expanduser().resolve()
            if (custom_output_dir and custom_output_dir.strip())
            else self.output_folder
        )
        base_dir.mkdir(parents=True, exist_ok=True)

        cleaned_folder = self._sanitize_name(custom_folder_name)
        cleaned_subfolder = self._sanitize_name(preset_subfolder)

        if cleaned_folder:
            folder_name = cleaned_folder
        else:
            timestamp = datetime.now().strftime("%H-%M_%d-%m-%y")
            if cleaned_subfolder:
                folder_name = (
                    f"{count}_{cleaned_subfolder}_{preset_name}_{timestamp}"
                )
            else:
                folder_name = f"{count}_{preset_name}_images_{timestamp}"

        output_folder = base_dir / folder_name
        counter = 2
        while output_folder.exists():
            output_folder = base_dir / f"{folder_name}_{counter}"
            counter += 1

        output_folder.mkdir(parents=True, exist_ok=True)
        return output_folder

    def _build_output_filename(
        self,
        input_path: Path,
        custom_name: str | None,
        index: int,
        total: int,
    ) -> str:
        cleaned = self._sanitize_name(custom_name)
        if not cleaned:
            return input_path.name
        ext = input_path.suffix
        return f"{cleaned}{ext}" if total == 1 else f"{cleaned}_{index:03d}{ext}"

    def _get_unique_output_path(self, output_folder: Path, filename: str) -> Path:
        output_path = output_folder / filename
        if not output_path.exists():
            return output_path
        original = Path(filename)
        counter = 2
        while True:
            output_path = output_folder / f"{original.stem}_{counter}{original.suffix}"
            if not output_path.exists():
                return output_path
            counter += 1

    def process_photos(
        self,
        custom_output_dir=None,
        custom_name=None,
        custom_folder_name=None,
    ):
        if self.processing:
            return {"success": False, "error": "Already processing."}
        if not self.photo_paths:
            return {"success": False, "error": "No photos selected."}
        if not self.selected_preset_name:
            return {"success": False, "error": "No preset selected."}

        preset = self._all_presets_map().get(self.selected_preset_name)
        if preset is None:
            return {"success": False, "error": "Preset not found."}

        photos = list(self.photo_paths)
        self.processing = True
        self.processing_status = {
            "processing": True,
            "progress": 0.0,
            "current": 0,
            "total": len(photos),
            "status": "Preparing photos...",
            "successful": 0,
            "failed": 0,
            "output_folder": None,
        }

        thread = threading.Thread(
            target=self._process_worker,
            args=(photos, preset, custom_output_dir, custom_name, custom_folder_name),
            daemon=True,
        )
        thread.start()
        return {"success": True}

    def _process_worker(
        self,
        photos,
        preset,
        custom_output_dir=None,
        custom_name=None,
        custom_folder_name=None,
    ):
        total = len(photos)
        successful = 0
        failed = 0

        is_user = bool(preset.get("is_user"))
        label = (
            self._sanitize_name(preset["display_name"])
            if is_user
            else preset["name"]
        )
        subfolder = preset["category"] if is_user else None

        output_folder = self._create_output_folder(
            total,
            label,
            custom_output_dir=custom_output_dir,
            custom_folder_name=custom_folder_name,
            preset_subfolder=subfolder,
        )

        for index, input_path in enumerate(photos, start=1):
            try:
                filename = self._build_output_filename(input_path, custom_name, index, total)
                output_path = self._get_unique_output_path(output_folder, filename)
                process_image(input_path, output_path, preset["settings"])
                successful += 1
            except Exception:
                failed += 1

            self.processing_status = {
                "processing": True,
                "progress": index / total,
                "current": index,
                "total": total,
                "status": f"Editing {index} of {total}...",
                "successful": successful,
                "failed": failed,
                "output_folder": str(output_folder),
            }

        self.processing = False
        self.last_output_folder = output_folder
        self.processing_status = {
            "processing": False,
            "progress": 1.0,
            "current": total,
            "total": total,
            "status": (
                f"Finished — {successful} photo{'s' if successful != 1 else ''} edited successfully."
                if failed == 0
                else f"Finished — {successful} succeeded, {failed} failed."
            ),
            "successful": successful,
            "failed": failed,
            "output_folder": str(output_folder),
        }

    # ---------------------------------------------------------
    # Manual Edit
    # ---------------------------------------------------------

    def get_manual_preset_settings(self, preset_name):
        preset = self._all_presets_map().get(preset_name)
        if preset is None:
            return {"success": False, "error": "Preset not found."}
        return {
            "success": True,
            "name": preset["name"],
            "settings": dict(preset["settings"]),
        }

    def _build_manual_settings_from_dict(self, adjustments, base_settings=None):
        if not isinstance(adjustments, dict):
            raise ValueError("Manual adjustments must be an object.")

        settings = dict(base_settings or {})
        settings["colour_grading"] = dict(
            (base_settings or {}).get("colour_grading", {})
        )

        ranges = {
            "contrast": (-100, 100),
            "saturation": (-100, 100),
            "highlights": (-100, 100),
            "shadows": (-100, 100),
            "warmth": (-100, 100),
            "exposure": (-100, 100),
            "hue_shift": (-180, 180),
            "fade": (0, 100),
            "sepia": (0, 100),
            "blur": (0, 100),
            "sharpen": (0, 100),
            "grain": (0, 100),
            "vignette": (-100, 100),
        }

        for key, (minimum, maximum) in ranges.items():
            if key not in adjustments:
                continue
            value = adjustments[key]
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError(f"Invalid value for {key}.")
            settings[key] = max(minimum, min(maximum, value))

        colour_keys = {
            "red", "orange", "yellow", "green",
            "cyan", "blue", "purple", "magenta",
        }
        colours = adjustments.get("colour_grading", {})
        if not isinstance(colours, dict):
            raise ValueError("Colour grading adjustments must be an object.")

        for colour in colour_keys:
            if colour not in colours:
                continue
            value = colours[colour]
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError(f"Invalid value for {colour} colour grading.")
            settings["colour_grading"][colour] = max(-100, min(100, value))

        return True, settings

    def _build_manual_settings(self, preset_name, adjustments):
        preset = self._all_presets_map().get(preset_name)
        if preset is None:
            raise ValueError("Preset not found.")
        _, settings = self._build_manual_settings_from_dict(
            adjustments, base_settings=preset["settings"]
        )
        return preset, settings

    def generate_manual_preview(self, preset_name, adjustments):
        if not self.photo_paths:
            return {"success": False, "error": "No photos selected."}

        if not (0 <= self.selected_photo_index < len(self.photo_paths)):
            self.selected_photo_index = 0

        try:
            _, settings = self._build_manual_settings(preset_name, adjustments)
            input_path = self.photo_paths[self.selected_photo_index]
            self.preview_token += 1
            token = self.preview_token
            output_path = self.preview_directory / f"manual_preview_{token}.jpg"

            process_image(input_path, output_path, settings)
            with Image.open(output_path) as image:
                image = ImageOps.exif_transpose(image).convert("RGB")
                image.save(output_path, "JPEG", quality=92)

            return {
                "success": True,
                "token": token,
                "before": self._image_to_uri(input_path),
                "after": self._image_to_uri(output_path),
            }
        except Exception as error:
            return {"success": False, "error": str(error)}

    def process_manual_photos(
        self,
        preset_name,
        adjustments,
        custom_output_dir=None,
        custom_name=None,
        custom_folder_name=None,
    ):
        if self.processing:
            return {"success": False, "error": "Already processing."}
        if not self.photo_paths:
            return {"success": False, "error": "No photos selected."}

        try:
            preset, settings = self._build_manual_settings(preset_name, adjustments)
        except Exception as error:
            return {"success": False, "error": str(error)}

        photos = list(self.photo_paths)
        settings = dict(settings)
        settings["colour_grading"] = dict(settings.get("colour_grading", {}))

        self.processing = True
        self.processing_status = {
            "processing": True,
            "progress": 0.0,
            "current": 0,
            "total": len(photos),
            "status": "Preparing manual edits...",
            "successful": 0,
            "failed": 0,
            "output_folder": None,
        }

        thread = threading.Thread(
            target=self._manual_process_worker,
            args=(photos, preset, settings, custom_output_dir, custom_name, custom_folder_name),
            daemon=True,
        )
        thread.start()
        return {"success": True}

    def _manual_process_worker(
        self,
        photos,
        preset,
        settings,
        custom_output_dir=None,
        custom_name=None,
        custom_folder_name=None,
    ):
        total = len(photos)
        successful = 0
        failed = 0

        is_user = bool(preset.get("is_user"))
        base_label = (
            self._sanitize_name(preset["display_name"])
            if is_user
            else preset["name"]
        )
        subfolder = preset["category"] if is_user else None

        output_folder = self._create_output_folder(
            total,
            f"{base_label}_manual",
            custom_output_dir=custom_output_dir,
            custom_folder_name=custom_folder_name,
            preset_subfolder=subfolder,
        )

        for index, input_path in enumerate(photos, start=1):
            try:
                filename = self._build_output_filename(input_path, custom_name, index, total)
                output_path = self._get_unique_output_path(output_folder, filename)
                process_image(input_path, output_path, settings)
                successful += 1
            except Exception:
                failed += 1

            self.processing_status = {
                "processing": True,
                "progress": index / total,
                "current": index,
                "total": total,
                "status": f"Exporting manual edits: {index} of {total}...",
                "successful": successful,
                "failed": failed,
                "output_folder": str(output_folder),
            }

        self.processing = False
        self.last_output_folder = output_folder
        self.processing_status = {
            "processing": False,
            "progress": 1.0,
            "current": total,
            "total": total,
            "status": (
                f"Finished — {successful} photo{'s' if successful != 1 else ''} edited successfully."
                if failed == 0
                else f"Finished — {successful} succeeded, {failed} failed."
            ),
            "successful": successful,
            "failed": failed,
            "output_folder": str(output_folder),
        }

    def get_processing_status(self):
        return self.processing_status

    # ---------------------------------------------------------
    # Output
    # ---------------------------------------------------------

    def open_output_folder(self):
        folder = (
            self.last_output_folder
            if (self.last_output_folder and self.last_output_folder.exists())
            else self.output_folder
        )
        try:
            if sys.platform == "darwin":
                subprocess.run(["open", str(folder)], check=False)
            elif sys.platform == "win32":
                os.startfile(str(folder))
            else:
                subprocess.run(["xdg-open", str(folder)], check=False)
            return {"success": True}
        except Exception as error:
            return {"success": False, "error": str(error)}


def get_app_version() -> str:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[3]))
    data = tomllib.loads((base / "pyproject.toml").read_text(encoding="utf-8"))
    return data["project"]["version"]

def main():
    api = LumaAPI()
    window = webview.create_window(
        "Luma",
        (
            (Path(sys._MEIPASS) / "luma" / "app" / "web" / "index.html")
            if getattr(sys, "frozen", False)
            else (Path(__file__).parent / "web" / "index.html")
        ).as_uri(),
        js_api=api,
        width=1450,
        height=900,
        min_size=(1180, 760),
        background_color="#111111",
    )
    api.window = window
    webview.start(debug=False)


if __name__ == "__main__":
    main()