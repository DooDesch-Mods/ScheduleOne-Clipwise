using System;
using System.Collections.Generic;
using Il2CppScheduleOne.Audio;
using Il2CppScheduleOne.Core.Audio;

namespace Clipwise.UI
{
    /// <summary>
    /// What the picker sounds like: the game's own page, tick and marker clips, at the player's effects volume.
    ///
    /// The file depends on nothing else in the mod but <see cref="Core"/>'s log, so another mod's picker can carry
    /// the same table and sound the same.
    /// </summary>
    internal static class PickerSounds
    {
        /// <summary>One sound: the clips it takes turns through, how loud it is, and the game resource that holds
        /// them when no loaded object does.</summary>
        private sealed class Sound
        {
            internal string[] Clips;
            internal float Volume;
            internal float PitchSpread;
            internal string Resource;
        }

        private static readonly Dictionary<string, Sound> Sounds = new(StringComparer.Ordinal)
        {
            // The second sheet folding open or shut.
            ["page"] = new Sound { Clips = new[] { "Page flip" }, Volume = 0.45f, PitchSpread = 0.05f },
            // The pointer arriving on an item. Quiet, because a sweep over the grid plays several.
            ["tick"] = new Sound { Clips = new[] { "Tick 1", "Tick 2", "Tick 3" }, Volume = 0.12f, PitchSpread = 0.04f },
            // The pen coming out to circle the choice.
            ["mark"] = new Sound
            {
                Clips = new[] { "Marker_Remove_Cap_02" }, Volume = 0.5f, PitchSpread = 0.04f,
                Resource = "growing/sporesyringe/SporeSyringe_StationItem",
            },
        };

        /// <summary>Ticks closer together than this are dropped: a sweep across a row is a rustle, not a rattle.</summary>
        private const float TickGap = 0.045f;

        private static readonly Dictionary<string, AudioClip> Found = new(StringComparer.Ordinal);
        private static AudioSource _source;
        private static float _lastTick;
        private static int _turn;

        /// <summary>Play one of the sounds above. False for a name that is not in the table.</summary>
        internal static bool Play(string name)
        {
            if (name == null || !Sounds.TryGetValue(name, out Sound sound))
            {
                Core.WarnThrottled("sound-unknown", "Clipwise: the page asked for an unknown sound '" + name + "'.");
                return false;
            }

            try
            {
                if (name == "tick")
                {
                    if (Time.unscaledTime - _lastTick < TickGap) return true;
                    _lastTick = Time.unscaledTime;
                }

                AudioClip clip = Find(sound.Clips[_turn++ % sound.Clips.Length], sound.Resource);
                if (clip == null) return true;

                AudioSource source = Source();
                source.volume = Slider();
                source.pitch = UnityEngine.Random.Range(1f - sound.PitchSpread, 1f + sound.PitchSpread);
                source.PlayOneShot(clip, sound.Volume);
                Core.LogDebug("[Clipwise] sound: " + name + " (" + clip.name + ").");
            }
            catch (Exception e)
            {
                Core.WarnThrottled("sound-" + name, "Clipwise: the '" + name + "' sound could not be played: " + e.Message);
            }

            return true;
        }

        private static AudioClip Find(string clipName, string resource)
        {
            if (Found.TryGetValue(clipName, out AudioClip known) && known != null) return known;

            AudioClip clip = null;
            var loaded = Resources.FindObjectsOfTypeAll<AudioClip>();
            for (int i = 0; loaded != null && i < loaded.Length; i++)
                if (loaded[i] != null && loaded[i].name == clipName) { clip = loaded[i]; break; }

            if (clip == null && resource != null)
            {
                GameObject holder = Resources.Load<GameObject>(resource);
                var sources = holder != null ? holder.GetComponentsInChildren<AudioSource>(true) : null;
                for (int i = 0; sources != null && i < sources.Length; i++)
                    if (sources[i].clip != null && sources[i].clip.name == clipName) { clip = sources[i].clip; break; }
            }

            if (clip == null)
            {
                Core.WarnThrottled("sound-missing-" + clipName, "Clipwise: the game sound '" + clipName + "' is not loaded, so it stays silent.");
                return null;
            }

            Found[clipName] = clip;
            return clip;
        }

        /// <summary>A flat source of the mod's own. A bare Unity source ignores the player's sound sliders, so it is
        /// routed through the game's mixer and its volume follows the effects slider.</summary>
        private static AudioSource Source()
        {
            if (_source != null) return _source;

            var holder = new GameObject("Clipwise.PickerSounds");
            UnityEngine.Object.DontDestroyOnLoad(holder);
            _source = holder.AddComponent<AudioSource>();
            _source.playOnAwake = false;
            _source.spatialBlend = 0f;
            if (Singleton<AudioManager>.InstanceExists) _source.outputAudioMixerGroup = Singleton<AudioManager>.Instance.MainGameMixer;
            else Core.WarnThrottled("sound-mixer", "Clipwise: no audio manager, so the picker's sounds bypass the game's mixer.");
            return _source;
        }

        private static float Slider()
            => Singleton<AudioManager>.InstanceExists ? Singleton<AudioManager>.Instance.GetVolume(EAudioType.FX) : 1f;
    }
}
