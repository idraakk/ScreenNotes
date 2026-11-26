(() => {
  globalThis.ScreenNotesLocalVoice = function localVoice({ send, status, receive, activeChanged, needsPermission, listening, showDraft }) {
    let target;
    let take;
    let generation = 0;
    let queue = Promise.resolve();
    let processing = Promise.resolve();
    let pending = 0;

    const command = (action, id) => send({ type: 'whisper-control', action, id });
    const instructions = {
      topic: 'Recording topic. Press Tab for the study note.',
      note: 'Recording study note. Press Tab for the recall question.',
      recall: 'Recording recall question. Press Tab to finish or save the capture.'
    };

    function schedulePreview(recording, version, delay = 1400) {
      recording.previewTimer = setTimeout(async () => {
        if (version !== generation || take !== recording || target !== recording.field) return;
        try {
          const draft = await command('preview', recording.id);
          if (draft && version === generation && take === recording && target === recording.field) {
            showDraft(recording.field, draft.text, draft.settled);
          }
        } catch { /* A draft failure does not interrupt the final recording. */ }
        if (version === generation && take === recording && target === recording.field) {
          schedulePreview(recording, version, 1300);
        }
      }, delay);
    }

    function clearTake(recording) {
      clearTimeout(recording?.timer);
      clearTimeout(recording?.previewTimer);
      listening();
      if (recording) showDraft(recording.field, '');
    }

    function transcribe(completed, version) {
      pending++;
      const result = command('transcribe', completed.id).then(text => ({ text }), error => ({ error }));
      processing = processing.then(async () => {
        const { text, error } = await result;
        if (version !== generation) return;
        pending--;
        if (text) receive(completed.field, [text]);
        if (!target && !take && !pending) {
          activeChanged(false);
          status(error ? error.message : text ? 'Dictation added.' : 'No speech found. You can type here.');
        } else if (error) {
          status('A recording could not be transcribed. You can check the field and type the missing text.');
        }
      });
    }

    function enqueue() {
      const version = generation;
      queue = queue.then(async () => {
        if (version !== generation) return;
        if (take && take.field !== target) {
          const completed = take;
          clearTake(completed);
          if (!target) status('Transcribing locally…');
          const ready = await command('seal', completed.id);
          if (version !== generation) {
            command('cancel', completed.id).catch(() => {});
            return;
          }
          take = undefined;
          if (ready) transcribe(completed, version);
        }
        if (!target || take) {
          if (!target && !pending) {
            activeChanged(false);
            status('Dictation finished. You can type or save.');
          }
          return;
        }
        const recording = { field: target, id: crypto.randomUUID() };
        take = recording;
        status('Starting the microphone…');
        const result = await command('start', recording.id);
        if (version !== generation) {
          command('cancel', recording.id).catch(() => {});
          return;
        }
        if (result?.needsPermission) {
          take = target = undefined;
          activeChanged(false);
          needsPermission();
          status('Set up the microphone to start dictation automatically.');
          return;
        }
        if (!result?.started) throw new Error('Could not start the microphone.');
        status(instructions[recording.field]);
        listening(recording.field);
        schedulePreview(recording, version);
        recording.timer = setTimeout(() => {
          target = undefined;
          enqueue();
        }, 60000);
      }).catch(error => {
        if (version !== generation) return;
        if (take) command('cancel', take.id).catch(() => {});
        clearTake(take);
        take = target = undefined;
        activeChanged(false);
        status(error.message || 'Whisper could not transcribe this recording.');
      });
      return queue;
    }

    return {
      get active() { return Boolean(target || take || pending); },
      use(field) {
        if (target === field) return;
        target = field;
        activeChanged(true);
        enqueue();
      },
      async finish() {
        if (!this.active) return;
        target = undefined;
        await enqueue();
        await processing;
      },
      stop() {
        generation++;
        clearTake(take);
        if (take) command('cancel', take.id).catch(() => {});
        take = target = undefined;
        pending = 0;
        queue = processing = Promise.resolve();
        activeChanged(false);
        status('Dictation off. You can type. Press Esc again to cancel.');
      },
      destroy() { this.stop(); }
    };
  };
})();
