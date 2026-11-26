(() => {
  globalThis.ScreenNotesLocalVoice = function localVoice({ send, status, receive, activeChanged, failed, needsPermission }) {
    let target;
    let take;
    let generation = 0;
    let queue = Promise.resolve();

    const command = (action, id) => send({ type: 'whisper-control', action, id });

    function enqueue() {
      const version = generation;
      queue = queue.catch(() => {}).then(async () => {
        if (version !== generation) return;
        if (take && take.field !== target) {
          const completed = take;
          clearTimeout(take.timer);
          status('Transcribing locally…');
          const result = await command('finish', completed.id);
          if (version !== generation) return;
          take = undefined;
          if (result) receive(completed.field, [result]);
          if (!target) status(result ? 'Dictation added.' : 'No speech found. Try a short recording.');
        }
        if (!target || take) {
          if (!target) activeChanged(false);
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
          failed();
          needsPermission();
          status('Set up the microphone once, then return to this capture.');
          return;
        }
        if (!result?.started) throw new Error('Could not start the microphone.');
        status(recording.field === 'topic' ? 'Recording topic. Press Tab when done.' : 'Recording study note. Select Finish dictation when done.');
        recording.timer = setTimeout(() => {
          target = undefined;
          enqueue();
        }, 60000);
      }).catch(error => {
        if (version !== generation) return;
        if (take) command('cancel', take.id).catch(() => {});
        clearTimeout(take?.timer);
        take = target = undefined;
        activeChanged(false);
        failed();
        status(error.message || 'Whisper could not transcribe this recording.');
      });
      return queue;
    }

    return {
      get active() { return Boolean(target || take); },
      use(field) {
        if (target === field) return;
        target = field;
        activeChanged(true);
        enqueue();
      },
      finish() {
        target = undefined;
        return enqueue();
      },
      stop() {
        generation++;
        clearTimeout(take?.timer);
        if (take) command('cancel', take.id).catch(() => {});
        take = target = undefined;
        queue = Promise.resolve();
        activeChanged(false);
        status('Dictation off.');
      },
      destroy() { this.stop(); }
    };
  };
})();
