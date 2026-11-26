(() => {
  globalThis.ScreenNotesLocalVoice = function localVoice({ send, status, receive, activeChanged, needsPermission, listening, showDraft }) {
    let requested;
    let generation = 0;
    let controls = Promise.resolve();
    let processing = Promise.resolve();
    let pending = 0;
    const openTakes = new Set();

    const command = (action, id) => send({ type: 'whisper-control', action, id });
    const instructions = {
      topic: 'Recording topic. Release Q to transcribe.',
      note: 'Recording study note. Release Q to transcribe.',
      recall: 'Recording recall question. Release Q to transcribe.'
    };

    function schedulePreview(take, delay = 1400) {
      take.previewTimer = setTimeout(async () => {
        if (requested !== take) return;
        try {
          const draft = await command('preview', take.id);
          if (draft && requested === take) showDraft(take.field, draft.text, draft.settled);
        } catch { /* Drafts are optional. Keep recording the final audio. */ }
        if (requested === take) schedulePreview(take, 1300);
      }, delay);
    }

    function clearTake(take) {
      clearTimeout(take?.timer);
      clearTimeout(take?.previewTimer);
      listening();
      if (take) showDraft(take.field, '');
    }

    function transcribe(take) {
      const result = command('transcribe', take.id).then(text => ({ text }), error => ({ error }));
      processing = processing.then(async () => {
        const { text, error } = await result;
        if (take.generation !== generation) return;
        pending--;
        if (text) receive(take.field, [text]);
        if (!requested && !pending) {
          activeChanged(false);
          status(error ? error.message : text ? 'Dictation added. Hold Q to dictate again.' : 'No speech found. Hold Q to try again.');
        }
      });
    }

    function failed(take, error) {
      if (take.generation !== generation) return;
      if (requested === take) {
        requested = undefined;
        clearTake(take);
      }
      openTakes.delete(take.id);
      command('cancel', take.id).catch(() => {});
      if (!requested && !pending) {
        activeChanged(false);
        status(error.message || 'Could not record. Hold Q to try again.');
      }
    }

    function release() {
      const take = requested;
      if (!take) return;
      requested = undefined;
      clearTake(take);
      pending++;
      if (take.started) status('Transcribing locally…');
      else command('cancel', take.id).catch(() => {});
      controls = controls.then(async () => {
        if (take.generation !== generation) return;
        if (!take.started) {
          openTakes.delete(take.id);
          pending--;
          if (!requested && !pending) {
            activeChanged(false);
            if (!take.needsPermission) status('Hold Q to dictate.');
          }
          return;
        }
        const ready = await command('seal', take.id);
        openTakes.delete(take.id);
        if (take.generation !== generation) {
          command('cancel', take.id).catch(() => {});
          return;
        }
        if (ready) transcribe(take);
        else {
          pending--;
          if (!requested && !pending) {
            activeChanged(false);
            status('No speech found. Hold Q to try again.');
          }
        }
      }).catch(error => {
        if (take.generation === generation) pending--;
        failed(take, error);
      });
    }

    return {
      get active() { return Boolean(requested || pending); },
      use(field) {
        if (requested) return;
        const take = { field, id: crypto.randomUUID(), generation };
        requested = take;
        openTakes.add(take.id);
        activeChanged(true);
        status('Starting the microphone…');
        controls = controls.then(async () => {
          if (take.generation !== generation || requested !== take) return;
          const result = await command('start', take.id);
          if (take.generation !== generation) {
            command('cancel', take.id).catch(() => {});
            return;
          }
          if (result?.needsPermission) {
            openTakes.delete(take.id);
            take.needsPermission = true;
            needsPermission();
            if (requested === take) requested = undefined;
            if (!requested && !pending) activeChanged(false);
            status('Set up the microphone, then hold Q to dictate.');
            return;
          }
          if (!result?.started) throw new Error('Could not start the microphone.');
          take.started = true;
          if (requested !== take) return;
          status(instructions[field]);
          listening(field);
          schedulePreview(take);
          take.timer = setTimeout(release, 60000);
        }).catch(error => failed(take, error));
      },
      release,
      async finish() {
        release();
        await controls;
        await processing;
      },
      stop() {
        generation++;
        clearTake(requested);
        for (const id of openTakes) command('cancel', id).catch(() => {});
        openTakes.clear();
        requested = undefined;
        pending = 0;
        controls = processing = Promise.resolve();
        activeChanged(false);
        status('Dictation off. Press Esc again to cancel.');
      },
      destroy() { this.stop(); }
    };
  };
})();
