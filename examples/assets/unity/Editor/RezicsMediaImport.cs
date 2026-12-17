#if UNITY_EDITOR
using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;

namespace Rezics.Editor
{
    public sealed class RezicsMediaImport : EditorWindow
    {
        private const string Title = "Import REZICS media";
        private const int MaxBytes = 32 * 1024 * 1024;

        [Serializable]
        private sealed class Envelope
        {
            public string payload = "";
            public string sha256 = "";
        }

        [Serializable]
        private sealed class Media
        {
            public string format = "";
            public string project = "";
            public string sha256 = "";
            public int size = 0;
            public string extension = "";
            public string review = "";
        }

        [NonSerialized] private Media media;
        [NonSerialized] private string reviewHash;
        [NonSerialized] private string source;
        [NonSerialized] private Vector2 scroll;

        private static string Digest(byte[] bytes)
        {
            using var sha = SHA256.Create();
            return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
        }

        private static byte[] ReadBounded(string path, int limit)
        {
            if ((File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw new InvalidDataException();
            using var input = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            var size = input.Length;
            if (size < 1 || size > limit) throw new InvalidDataException();
            using var reader = new BinaryReader(input);
            var bytes = reader.ReadBytes((int)size);
            if (bytes.Length != size || input.Length != size) throw new InvalidDataException();
            return bytes;
        }

        private static bool Pinned(string value)
        {
            return value != null && Regex.IsMatch(value, @"\A[a-f0-9]{64}\z");
        }

        [MenuItem("Tools/REZICS/Import reviewed media")]
        private static void Choose()
        {
            string path = EditorUtility.OpenFilePanel("Choose a REZICS import review", "", "json");
            if (string.IsNullOrEmpty(path)) return;

            Media selected;
            Envelope envelope;
            try
            {
                var json = new UTF8Encoding(false, true).GetString(ReadBounded(path, 160 * 1024));
                envelope = JsonUtility.FromJson<Envelope>(json);
                if (envelope == null || String.IsNullOrEmpty(envelope.payload) ||
                    Digest(Encoding.UTF8.GetBytes(envelope.payload)) != envelope.sha256)
                    throw new InvalidDataException();

                selected = JsonUtility.FromJson<Media>(envelope.payload);
                if (selected == null || selected.format != "rezics.media.v1" ||
                    !Pinned(selected.project) || !Pinned(selected.sha256) ||
                    String.IsNullOrWhiteSpace(selected.review) || selected.size < 1 || selected.size > MaxBytes ||
                    !Regex.IsMatch(selected.extension ?? "", @"\A(png|jpg|jpeg|wav|mp3|ogg)\z"))
                    throw new InvalidDataException();
            }
            catch (Exception)
            {
                EditorUtility.DisplayDialog(Title,
                    "Choose a valid import review for a PNG, JPEG, WAV, Ogg Vorbis or MP3 file up to 32 MiB.", "OK");
                return;
            }

            string file = EditorUtility.OpenFilePanel("Choose the reviewed local file", "", selected.extension);
            if (string.IsNullOrEmpty(file)) return;
            if (!String.Equals(Path.GetExtension(file), "." + selected.extension, StringComparison.OrdinalIgnoreCase))
            {
                EditorUtility.DisplayDialog(Title, "Select the file in the reviewed format.", "OK");
                return;
            }
            var window = CreateInstance<RezicsMediaImport>();
            window.titleContent = new GUIContent(Title);
            window.minSize = new Vector2(640, 360);
            window.media = selected;
            window.reviewHash = envelope.sha256;
            window.source = file;
            window.ShowModalUtility();
        }

        private void OnGUI()
        {
            if (media == null)
            {
                if (GUILayout.Button("Close this expired selection")) Close();
                return;
            }

            string name = "Rezics-" + media.sha256.Substring(0, 24) + "." + media.extension;
            var plain = new GUIStyle(EditorStyles.wordWrappedLabel) { richText = false };
            EditorGUILayout.LabelField("Compare the review digest and check the terms.", EditorStyles.boldLabel);
            scroll = EditorGUILayout.BeginScrollView(scroll);
            foreach (var pair in new[] {
                ("Review SHA-256", reviewHash), ("Project SHA-256", media.project), ("File SHA-256", media.sha256)
            })
            {
                EditorGUILayout.LabelField(pair.Item1, EditorStyles.boldLabel);
                EditorGUILayout.SelectableLabel(pair.Item2, plain, GUILayout.Height(EditorGUIUtility.singleLineHeight * 2));
            }
            GUILayout.Label("Destination  Assets/" + name + "\nBytes  " + media.size + "\nSource  " + source, plain);
            EditorGUILayout.Space();
            EditorGUILayout.LabelField("Publisher information and usage review", EditorStyles.boldLabel);
            GUILayout.Label(media.review, plain);
            EditorGUILayout.EndScrollView();
            EditorGUILayout.BeginHorizontal();
            bool cancel = GUILayout.Button("Cancel");
            bool accept = GUILayout.Button("Import file");
            EditorGUILayout.EndHorizontal();
            if (accept)
            {
                var selection = media;
                var path = source;
                EditorApplication.delayCall += () => Publish(selection, path, name);
            }
            if (cancel || accept) Close();
        }

        private static bool MatchesHeader(byte[] data, string extension)
        {
            if (data.Length < 12) return false;
            string head = Encoding.ASCII.GetString(data, 0, 4);
            switch (extension)
            {
                case "png":
                    return BitConverter.ToString(data, 0, 8) == "89-50-4E-47-0D-0A-1A-0A";
                case "jpg":
                case "jpeg":
                    return data[0] == 255 && data[1] == 216 && data[2] == 255;
                case "wav":
                    return head == "RIFF" && Encoding.ASCII.GetString(data, 8, 4) == "WAVE";
                case "mp3":
                    return head.StartsWith("ID3", StringComparison.Ordinal) || (data[0] == 255 && (data[1] & 224) == 224);
                case "ogg":
                    if (head != "OggS" || data.Length < 35) return false;
                    int start = 27 + data[26];
                    return start + 7 <= data.Length && data[start] == 1 &&
                        Encoding.ASCII.GetString(data, start + 1, 6) == "vorbis";
                default:
                    return false;
            }
        }

        private static void Publish(Media selected, string sourcePath, string name)
        {
            string asset = "Assets/" + name;
            string path = Path.Combine(Application.dataPath, name);
            bool created = false;
            try
            {
                var bytes = ReadBounded(sourcePath, MaxBytes);
                if (bytes.Length != selected.size || Digest(bytes) != selected.sha256 ||
                    !MatchesHeader(bytes, selected.extension))
                {
                    EditorUtility.DisplayDialog(Title, "The selected file failed its size, digest or header check.", "OK");
                    return;
                }
                if (File.Exists(path + ".meta") || Directory.Exists(path + ".meta"))
                    throw new IOException();
                // The name uses only the verified digest and an allowlisted extension.
                using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    created = true;
                    output.Write(bytes, 0, bytes.Length);
                }
                if (Digest(ReadBounded(path, MaxBytes)) != selected.sha256) throw new InvalidDataException();
            }
            catch (Exception)
            {
                if (created)
                {
                    try { File.Delete(path); }
                    catch (Exception) { Debug.LogWarning("Check incomplete import at " + asset); }
                }
                EditorUtility.DisplayDialog(Title, "Could not copy this file. Check the source and existing destination " + asset, "OK");
                return;
            }

            AssetDatabase.ImportAsset(asset, ImportAssetOptions.ForceSynchronousImport);
            var imported = AssetDatabase.LoadMainAssetAtPath(asset);
            if (!(imported is Texture2D) && !(imported is AudioClip))
            {
                EditorUtility.DisplayDialog(Title, "The copy was verified. Check the import settings and Console for " + asset, "OK");
                return;
            }
            Selection.activeObject = imported;
            EditorGUIUtility.PingObject(imported);
        }
    }
}
#endif
