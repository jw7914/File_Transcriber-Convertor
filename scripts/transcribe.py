#!/usr/bin/env python3

import argparse
import json
import sys
import traceback

import whisper


def build_parser():
    parser = argparse.ArgumentParser(description="Transcribe media files with Whisper.")
    parser.add_argument("--input", required=True, help="Path to the input media file")
    parser.add_argument("--model", default="base", help="Whisper model name")
    parser.add_argument("--task", default="transcribe", choices=["transcribe", "translate"])
    parser.add_argument("--language", default="", help="Optional source language code")
    return parser


def main():
    parser = build_parser()
    args = parser.parse_args()

    model = whisper.load_model(args.model)

    transcribe_kwargs = {
        "task": args.task,
        "fp16": False,
        "verbose": False,
    }

    if args.language:
        transcribe_kwargs["language"] = args.language

    result = model.transcribe(args.input, **transcribe_kwargs)
    segments = result.get("segments", [])

    payload = {
        "text": result.get("text", "").strip(),
        "language": result.get("language"),
        "task": args.task,
        "model": args.model,
        "segments": [
            {
                "id": segment.get("id"),
                "start": segment.get("start"),
                "end": segment.get("end"),
                "text": segment.get("text", "").strip(),
            }
            for segment in segments
        ],
    }

    json.dump(payload, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(str(error), file=sys.stderr)
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)
