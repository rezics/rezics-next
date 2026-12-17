@tool
extends EditorPlugin

const MENU := "Import REZICS media"
const MEDIA := ["png", "jpg", "jpeg", "webp", "wav", "mp3", "ogg"]
const MAX_MEDIA := 32 * 1024 * 1024

var _descriptor: FileDialog
var _media: FileDialog
var _confirm: ConfirmationDialog
var _details: TextEdit
var _notice: AcceptDialog
var _selected := {}
var _source := ""
var _review_hash := ""


func _enter_tree() -> void:
	var host := EditorInterface.get_base_control()
	_descriptor = FileDialog.new()
	_descriptor.title = "Choose the REZICS import review"
	_descriptor.access = FileDialog.ACCESS_FILESYSTEM
	_descriptor.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	_descriptor.add_filter("*.json", "REZICS import review")
	_descriptor.file_selected.connect(_read_review)
	host.add_child(_descriptor)

	_media = FileDialog.new()
	_media.access = FileDialog.ACCESS_FILESYSTEM
	_media.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	_media.file_selected.connect(_preview)
	_media.canceled.connect(_clear)
	host.add_child(_media)

	_confirm = ConfirmationDialog.new()
	_confirm.title = "Compare the review digest and check the terms"
	_confirm.ok_button_text = "Import file"
	_details = TextEdit.new()
	_details.editable = false
	_details.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	_details.custom_minimum_size = Vector2(320, 200)
	_confirm.add_child(_details)
	_confirm.confirmed.connect(_publish)
	_confirm.canceled.connect(_clear)
	host.add_child(_confirm)

	_notice = AcceptDialog.new()
	_notice.title = MENU
	host.add_child(_notice)
	add_tool_menu_item(MENU, _begin)


func _exit_tree() -> void:
	remove_tool_menu_item(MENU)
	for dialog in [_descriptor, _media, _confirm, _notice]:
		dialog.queue_free()


func _clear() -> void:
	_selected = {}
	_source = ""
	_review_hash = ""
	_details.text = ""


func _begin() -> void:
	_clear()
	_descriptor.popup_centered_clamped(Vector2i(720, 500))


func _message(message: String) -> void:
	_clear()
	_notice.dialog_text = message
	_notice.popup_centered_clamped.call_deferred(Vector2i(440, 140))


func _digest(value: Variant) -> bool:
	if not value is String or value.length() != 64:
		return false
	for digit in value:
		if not "0123456789abcdef".contains(digit):
			return false
	return true


func _read_review(path: String) -> void:
	var input := FileAccess.open(path, FileAccess.READ)
	if input == null:
		_message("Choose a local review from prepare.ts.")
		return
	var length := input.get_length()
	if length < 1 or length > 160 * 1024:
		_message("Choose a valid review from prepare.ts.")
		return
	var envelope: Variant = JSON.parse_string(input.get_buffer(length).get_string_from_utf8())
	input.close()
	if not envelope is Dictionary or not envelope.get("payload") is String:
		_message("Expected a REZICS import review.")
		return
	var payload: String = envelope.payload
	_review_hash = payload.sha256_text()
	if _review_hash != envelope.get("sha256"):
		_message("Review digest mismatch. Prepare a new selection.")
		return
	var picked: Variant = JSON.parse_string(payload)
	if not picked is Dictionary or picked.get("format") != "rezics.media.v1":
		_message("Unrecognized media review.")
		return
	if not _digest(picked.get("sha256")) or not _digest(picked.get("project")):
		_message("The project and file digests are required.")
		return
	if not MEDIA.has(picked.get("extension")) or not picked.get("review") is String:
		_message("Unsupported media review.")
		return
	var size: Variant = picked.get("size")
	if not (size is float or size is int) or not is_finite(size) or size < 1 or size > MAX_MEDIA or size != floorf(size):
		_message("Choose a reviewed file up to 32 MiB.")
		return
	_selected = picked
	_media.title = "Choose the reviewed local file"
	_media.clear_filters()
	_media.add_filter("*." + _selected.extension, "Selected format")
	_media.popup_centered_clamped.call_deferred(Vector2i(720, 500))


func _destination() -> String:
	return "res://rezics_" + _selected.sha256.left(24) + "/media." + _selected.extension


func _preview(path: String) -> void:
	if _selected.is_empty() or path.get_extension().to_lower() != _selected.extension:
		_message("Select the file in the reviewed format.")
		return
	_source = path
	_details.text = "\n".join(PackedStringArray([
		"Review SHA-256", _review_hash,
		"Project SHA-256", _selected.project,
		"File SHA-256", _selected.sha256,
		"Bytes  " + str(int(_selected.size)),
		"Destination  " + _destination(),
		"Local source  " + _source,
		"", "Publisher information and usage review", _selected.review
	]))
	_details.scroll_vertical = 0
	_confirm.popup_centered_clamped.call_deferred(Vector2i(720, 540))


func _matches_format(data: PackedByteArray) -> bool:
	if data.size() < 12:
		return false
	var head := data.slice(0, 12).hex_encode()
	match _selected.extension:
		"png":
			return head.begins_with("89504e470d0a1a0a")
		"jpg", "jpeg":
			return head.begins_with("ffd8ff")
		"webp":
			return head.begins_with("52494646") and head.ends_with("57454250")
		"wav":
			return head.begins_with("52494646") and head.ends_with("57415645")
		"mp3":
			return head.begins_with("494433") or (data[0] == 255 and (data[1] & 224) == 224)
		"ogg":
			if data.size() < 35 or not head.begins_with("4f676753"):
				return false
			var first := 27 + data[26]
			return first + 7 <= data.size() and data.slice(first, first + 7).hex_encode() == "01766f72626973"
	return false


func _verified_bytes() -> PackedByteArray:
	var file := FileAccess.open(_source, FileAccess.READ)
	if file == null or file.get_length() != int(_selected.size):
		return PackedByteArray()
	var data := file.get_buffer(int(_selected.size))
	file.close()
	if data.size() != int(_selected.size) or not _matches_format(data):
		return PackedByteArray()
	var hash := HashingContext.new()
	if hash.start(HashingContext.HASH_SHA256) != OK or hash.update(data) != OK:
		return PackedByteArray()
	if hash.finish().hex_encode() != _selected.sha256:
		return PackedByteArray()
	return data


func _publish() -> void:
	var filesystem := EditorInterface.get_resource_filesystem()
	if _selected.is_empty() or filesystem.is_scanning():
		_message("Wait for the editor scan to finish, then review the selection again.")
		return
	var data := _verified_bytes()
	if data.is_empty():
		_message("The local file failed its format, size or digest check.")
		return

	# Reserve a fresh directory. No publisher filename or directory enters the project path.
	var target := _destination()
	var folder := target.get_base_dir()
	var root := DirAccess.open("res://")
	if root == null or root.is_link(folder) or root.dir_exists(folder) or root.make_dir(folder) != OK:
		_message("Destination exists or is unavailable. Existing assets were left in place.")
		return
	if root.is_link(folder) or root.is_link(target) or FileAccess.file_exists(target):
		_message("The new destination changed. Check the project folder.")
		return
	var file := FileAccess.open(target, FileAccess.WRITE)
	if file == null:
		_message("Could not create the file. Check " + folder)
		return
	file.store_buffer(data)
	file.close()
	if FileAccess.get_sha256(target) != _selected.sha256:
		DirAccess.remove_absolute(target)
		_message("The copy failed verification. Check " + folder)
		return
	filesystem.scan()
	_message("Verified and copied to " + target + "\nCheck the FileSystem dock for Godot import status.")
