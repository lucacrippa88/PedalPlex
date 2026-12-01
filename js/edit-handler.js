
// Returns wrapGearCard() result when on the gears catalog page, else the raw $pedalDiv.
function _gearCardIfCatalog(pedal, $pedalDiv, userRole) {
  const onGears = window.location.pathname.endsWith('/gears') ||
                  window.location.pathname.endsWith('/gears_lazy');
  if (onGears && typeof wrapGearCard === 'function') {
    return wrapGearCard(pedal, $pedalDiv, userRole);
  }
  $pedalDiv.attr("data-author",    pedal.author  || "");
  $pedalDiv.attr("data-published", (pedal.published || "draft").toLowerCase());
  return $pedalDiv;
}

// A gear with presets (gear presets or users' presets) can't have its control names changed, because presets store
// the values by label: the characters must stay the same, upper/lower case is free (the server enforces the same rule).
// The field is free while typing; when the user leaves it, a label that differs (ignoring case) is restored.
function lockControlNamesIfHasPresets(iframe, gearId) {
  const token = localStorage.getItem('authToken');
  fetch('https://api.pedalplex.com/GEAR_HAS_PRESETS.php?id=' + encodeURIComponent(gearId), {
    headers: token ? { Authorization: 'Bearer ' + token } : {}
  })
  .then(r => r.json())
  .then(data => {
    if (!data || !data.hasPresets) return;
    const win = iframe.contentWindow;
    const $ = win && win.$;
    if (!$) return;

    const $controls = $('#controls');

    // Remember the original label of every existing control (only once)
    $controls.find('.ctrl-label').each(function () {
      if ($(this).data('lockedLabel') === undefined) $(this).data('lockedLabel', $(this).val());
    });

    $controls.off('.lockLabel')
      .on('input.lockLabel', '.ctrl-label', function () {
        const locked = $(this).data('lockedLabel');
        if (locked === undefined) return; // control added after the gear was opened: free to name
        const same = String($(this).val()).toLowerCase() === String(locked).toLowerCase();
        $(this).css('outline', same ? '' : '2px solid #da1e28');
      })
      .on('change.lockLabel', '.ctrl-label', function () {
        const locked = $(this).data('lockedLabel');
        if (locked === undefined) return;
        if (String($(this).val()).toLowerCase() !== String(locked).toLowerCase()) {
          $(this).val(locked).css('outline', '').trigger('input');
        }
      });

    // Single notice, whatever the number of controls or of times this runs
    const doc = win.document;
    if (!doc.getElementById('presets-lock-notice')) {
      $controls.before('<div id="presets-lock-notice" style="margin:8px 0;padding:8px 12px;border-left:3px solid #f1c21b;background:rgba(241,194,27,0.1);font-size:0.85rem;">' +
        'This gear has presets: control names must keep the same characters (only upper/lower case can change).</div>');
    }
  })
  .catch(err => console.error('GEAR_HAS_PRESETS check failed:', err));
}

// Edit gears in catalog page
function setupEditPedalHandler(pedals) {
  $(document).on("click", ".edit-btn", function () {

    let pedal = $(this).data("pedal");
    // Support both legacy .pedal wrapper and new .gear-card wrapper
    const pedalDiv = $(this).closest(".gear-card, .pedal");

    if (!pedal) {
      console.error("Pedal data not found!");
      return;
    }

    const openSwal = () => {

      const isAdmin = window.currentUser && window.currentUser.role === 'admin';
      const isAuthor = window.currentUser && window.currentUser.username === pedal.author;
      const isTemplate = (pedal.published || '').toLowerCase() === 'template';

      if (!(isAdmin || isAuthor || isTemplate)) {
        Swal.fire({
          title: 'Permission denied',
          text: 'You are not allowed to edit this gear.',
          icon: 'error',
          confirmButtonText: 'OK',
          customClass: { confirmButton: 'bx--btn bx--btn--primary' }
        });
        return;
      }


      // Locked pedals (template / reviewing / public): only the admin can delete them; save is also allowed to the author
      const isLockedStatus = ["template", "reviewing", "public"].includes((pedal.published || "").toLowerCase());
      let boolConfirmBtn = true;
      let boolDenyBtn = true;
      let boolCancelBtn = true;
      if (isLockedStatus && !isAdmin) {
          boolDenyBtn = false;
          if (!isAuthor) boolConfirmBtn = false;
      }

      const pedalCopy = JSON.parse(JSON.stringify(pedal));
      delete pedalCopy._rev;

      Swal.fire({
        title: `Edit ${gearLabel(pedal)}`,
        html: `
          <div class="builder-wrap" style="position:relative; width:100%; height:80vh;">
            <div id="builder-spinner" style="position:absolute;top:0;left:0;width:100%;height:100%;
                display:flex;align-items:center;justify-content:center;background:rgba(46,46,46,0.9);z-index:10;">
              <div class="bx--loading" style="width:40px;height:40px;">
                <svg class="bx--loading__svg" viewBox="-75 -75 150 150">
                  <circle class="bx--loading__background" cx="0" cy="0" r="26"></circle>
                  <circle class="bx--loading__stroke" cx="0" cy="0" r="26"></circle>
                </svg>
              </div>
            </div>
            <iframe src="create.html" style="width:100%; height:100%; border:none; display:none;" id="swal-builder-iframe"></iframe>
          </div>
        `,
        width: '100%',
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: boolConfirmBtn,
        showDenyButton: boolDenyBtn,
        showCancelButton: boolCancelBtn,
        confirmButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M13 24 4 15 5.414 13.586 13 21.171 26.586 7.586 28 9 13 24z'></path></svg>Save Gear",
        denyButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M12 12H14V24H12z'></path><path d='M18 12H20V24H18z'></path><path d='M4,6V8H6V28a2,2,0,0,0,2,2H24a2,2,0,0,0,2-2V8h2V6ZM8,28V8H24V28Z'></path><path d='M12 2H20V4H12z'></path></svg>Delete Gear",
        cancelButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M20,10H7.8149l3.5874-3.5859L10,5,4,11,10,17l1.4023-1.4146L7.8179,12H20a6,6,0,0,1,0,12H12v2h8a8,8,0,0,0,0-16Z'></path></svg>Cancel",
        footer: `<span class="modal-footer"><button id="duplicateBtn" class="bx--btn bx--btn--tertiary">
          <svg focusable="false" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" fill="currentColor" width="16" height="16" viewBox="0 0 32 32" aria-hidden="true" class="bx--btn__icon">
            <path d="M28,8h2V4a2.0021,2.0021,0,0,0-2-2H24V4h4Z"></path><path d="M17 2H21V4H17z"></path><path d="M28 11H30V15H28z"></path><path d="M28,18v4H24V10a2.0023,2.0023,0,0,0-2-2H10V4h4V2H10A2.0023,2.0023,0,0,0,8,4V8H4a2.0023,2.0023,0,0,0-2,2V28a2.0023,2.0023,0,0,0,2,2H22a2.0023,2.0023,0,0,0,2-2V24h4a2.0023,2.0023,0,0,0,2-2V18ZM22,28H4V10H22Z"></path>
          </svg>
          Clone Gear</button></span>`,
        customClass: {
          popup: 'builder-swal',
          confirmButton: 'bx--btn bx--btn--primary',
          denyButton: 'bx--btn bx--btn--danger',
          cancelButton: 'bx--btn bx--btn--secondary'
        },
        background: '#2e2e2e',
        color: '#ffffff',
        didOpen: () => {
          const iframe = document.getElementById('swal-builder-iframe');
          const spinner = document.getElementById('builder-spinner');

          iframe.addEventListener('load', () => {
            const checkReady = setInterval(() => {
              if (iframe.contentWindow && typeof iframe.contentWindow.syncUIFromJSON === 'function') {
                clearInterval(checkReady);
                iframe.contentWindow.syncUIFromJSON(pedalCopy);

                const idInput = iframe.contentWindow.document.getElementById('pedal-id');
                if (idInput) idInput.disabled = true;

                spinner.style.display = 'none';
                iframe.style.display = 'block';

                lockControlNamesIfHasPresets(iframe, pedal._id);
              }
            }, 100);
          });

          // Handle Clone button
          $("#duplicateBtn").on("click", () => {
            const newPedal = JSON.parse(JSON.stringify(pedal));
            delete newPedal._id;
            delete newPedal._rev;
            newPedal.published = "unverified";

            Swal.close();

            setTimeout(() => {
              Swal.fire({
                title: `Clone of ${gearLabel(pedal)}`,
                html: `<iframe src="create.html" class="builder-iframe" style="width:100%; height:80vh; border:none;" id="swal-duplicate-iframe"></iframe>`,
                width: '100%',
                showConfirmButton: true,
                showCancelButton: true,
                confirmButtonText: 'Save duplicate',
                cancelButtonText: 'Cancel',
                customClass: {
                    popup: 'builder-swal',
                    confirmButton: 'bx--btn bx--btn--primary',
                    cancelButton: 'bx--btn bx--btn--secondary'
                },
                background: '#2e2e2e',
                color: '#ffffff',
                didOpen: () => {
                  const dupIframe = document.getElementById('swal-duplicate-iframe');
                  dupIframe.addEventListener('load', () => {
                    const checkReady = setInterval(() => {
                      if (dupIframe.contentWindow && typeof dupIframe.contentWindow.syncUIFromJSON === 'function') {
                        clearInterval(checkReady);
                        dupIframe.contentWindow.syncUIFromJSON(newPedal);
                      }
                    }, 100);
                  });
                },
                preConfirm: () => {
                  const dupIframe = document.getElementById('swal-duplicate-iframe');
                  if (!dupIframe || !dupIframe.contentWindow || !dupIframe.contentWindow.getPedalValidation) {
                    Swal.showValidationMessage('Builder not ready');
                    return false;
                  }
                  const validation = dupIframe.contentWindow.getPedalValidation();
                  if (validation.hasMissingFields) {
                    Swal.showValidationMessage("Please fill all required fields!");
                    return false;
                  }
                  return validation.pedal;
                }
              }).then((dupResult) => {
                if (dupResult.isConfirmed) {
                  const newPedalData = dupResult.value;
                  const token = localStorage.getItem('authToken');

                  fetch('https://api.pedalplex.com/UPDATE_CATALOG.php', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'Authorization': 'Bearer ' + token
                    },
                    body: JSON.stringify(newPedalData)
                  })
                  .then(res => res.json())
                  .then(data => {
                    if (data.success) {
                      const createdPedal = {
                        ...newPedalData,
                        _id: data.id,
                        _rev: data.rev,
                        author: window.currentUser?.username || "",
                        canEdit: true
                      };
                      pedals.push(createdPedal);
                      const $pedalDiv = renderPedal(createdPedal, window.currentUser.role || "user");
                      const $appendEl = _gearCardIfCatalog(createdPedal, $pedalDiv, window.currentUser.role || "user");
                      $("#catalog").append($appendEl);
                      updatePedalCountsFromServer();
                      setupEditPedalHandler(pedals);

                      Swal.fire({
                        title: 'Cloned!',
                        text: 'Your gear has been cloned.',
                        icon: 'success',
                        confirmButtonText: 'OK',
                        customClass: { confirmButton: 'bx--btn bx--btn--primary' }
                      });
                    } else {
                      Swal.fire({ title: 'Error', text: data.error || 'Failed to save clone', icon: 'error', confirmButtonText: 'OK', customClass: { confirmButton: 'bx--btn bx--btn--primary' }});
                    }
                  });
                }
              });
            }, 200);
          });
        },
        preConfirm: () => {
          const iframe = document.getElementById('swal-builder-iframe');
          if (!iframe || !iframe.contentWindow || !iframe.contentWindow.getPedalValidation) {
            Swal.showValidationMessage('Builder not ready');
            return false;
          }

          const validation = iframe.contentWindow.buildJSON ? iframe.contentWindow.buildJSON() : iframe.contentWindow.getPedalValidation();

          const errors = [];
          if (validation.cssError) errors.push(`CSS Error: ${validation.cssError}`);
          if (validation.hasMissingFields) errors.push("Please fill all required fields!");
          if (validation.duplicateFound) errors.push("Duplicate control labels detected!");
          if (!validation.ledFound) errors.push("At least one LED is required!");

          if (errors.length > 0) {
            Swal.showValidationMessage(errors.join("<br>"));
            return false;
          }

          return validation.pedal;
        }
      }).then((result) => {
        if (result.isConfirmed) {
          const updated = result.value;
          updated._rev = pedal._rev;
          const revx = pedals.findIndex(p => p._rev === pedal._rev);
          if (revx !== -1) pedals[revx] = updated;

          Swal.showLoading();
          const token = localStorage.getItem('authToken');

          fetch('https://api.pedalplex.com/UPDATE_CATALOG.php', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify(updated)
          })
          .then(res => res.json())
          .then(data => {
            Swal.hideLoading();
            if (data.success) {
              const oldPedalId = pedal._id;
              // The server sends a public gear edited by a non-admin back to "unverified" (admin re-approval needed)
              const demoted = window.currentUser.role !== 'admin' && (pedal.published || '').toLowerCase() === 'public';
              const savedPedal = {
                ...updated,
                ...(demoted ? { published: 'unverified' } : {}),
                _id: data.id || updated._id || oldPedalId,
                _rev: data.rev || updated._rev,
                canEdit: true
              };

              const idx = pedals.findIndex(p =>
                p._id === savedPedal._id ||
                p._id === pedal._id ||
                p._rev === pedal._rev
              );

              if (idx !== -1) {
                pedals[idx] = savedPedal;
              } else {
                pedals.push(savedPedal);
              }

              pedal = savedPedal;

              const $old = $(`[data-pedal-id="${savedPedal._id}"], [data-pedal-id="${updated._id}"], [data-pedal-id="${oldPedalId}"]`).first();
              if ($old.length) {
                const $rawNew = renderPedal(savedPedal, window.currentUser.role || "user");
                const $new    = _gearCardIfCatalog(savedPedal, $rawNew, window.currentUser.role || "user");
                // If inside a .gear-card, replace the whole card; otherwise replace the element directly
                const $parent = $old.closest('.gear-card');
                ($parent.length ? $parent : $old).replaceWith($new);
              }
              updatePedalCountsFromServer();
              Swal.fire({
                title: 'Gear saved!',
                text: demoted ? 'The gear is now "unverified" until an admin approves your changes.' : undefined,
                icon: 'success',
                confirmButtonText: 'OK',
                customClass: { confirmButton: 'bx--btn bx--btn--primary' }
              });
            } else {
              Swal.fire('Error', data.error || 'Failed to save', 'error');
            }
          })
          .catch(err => {
            Swal.hideLoading();
            console.error("Gear save failed:", err);
            Swal.fire('Error', err.message || 'Failed to save', 'error');
          });
        } else if (result.isDenied) {
          Swal.fire({
            title: 'Are you sure?',
            text: `This will permanently delete "${gearLabel(pedal)}"`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M12 12H14V24H12z'></path><path d='M18 12H20V24H18z'></path><path d='M4,6V8H6V28a2,2,0,0,0,2,2H24a2,2,0,0,0,2-2V8h2V6ZM8,28V8H24V28Z'></path><path d='M12 2H20V4H12z'></path></svg>Yes, Delete",
            cancelButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M20,10H7.8149l3.5874-3.5859L10,5,4,11,10,17l1.4023-1.4146L7.8179,12H20a6,6,0,0,1,0,12H12v2h8a8,8,0,0,0,0-16Z'></path></svg>No, Cancel",
            customClass: {
                confirmButton: 'bx--btn bx--btn--danger',
                cancelButton: 'bx--btn bx--btn--secondary'
            }
          }).then((deleteConfirm) => {
            if (deleteConfirm.isConfirmed) {
              Swal.showLoading();
              const token = localStorage.getItem('authToken');

              fetch('https://api.pedalplex.com/DELETE_FROM_CATALOG.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                body: JSON.stringify({ _id: pedal._id, _rev: pedal._rev })
              })
              .then(res => res.text())
              .then(text => {
                let data;
                try { data = JSON.parse(text); } 
                catch (err) { throw new Error("Invalid JSON response from server."); }

                Swal.hideLoading();
                if (data.success) {
                  Swal.fire({
                    title: 'Deleted!',
                    text: 'The gear has been removed.',
                    icon: 'success',
                    confirmButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M13 24 4 15 5.414 13.586 13 21.171 26.586 7.586 28 9 13 24z'></path></svg>Ok",
                    customClass: { confirmButton: 'bx--btn bx--btn--primary' }
                  }).then(() => {
                    const idx = pedals.findIndex(p => p._id === pedal._id);
                    if (idx !== -1) pedals.splice(idx, 1);
                    $(`[data-pedal-id="${pedal._id}"]`).remove();
                    updatePedalCountsFromServer();
                  });
                } else {
                  Swal.fire({ title: 'Error', text: data.error || 'Failed to delete', icon: 'error', confirmButtonText: 'OK', customClass: { confirmButton: 'bx--btn bx--btn--primary' }});
                }
              })
              .catch(err => {
                Swal.hideLoading();
                Swal.fire('Error', err.message || 'Failed to delete', 'error');
              });
            }
          });
        }
      });
    }; // end openSwal

    // If controls are missing, fetch full pedal data before opening modal
    if (!pedal.controls || pedal.controls.length === 0) {
      const token = localStorage.getItem('authToken');

      fetch("https://api.pedalplex.com/GET_GEARS_BY_IDS.php", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({ ids: [pedal._id] })
      })
      .then(res => res.json())
      .then(fullPedalRes => {
        if (!fullPedalRes.docs || fullPedalRes.docs.length === 0) {
          console.warn("GET_PEDALS_BY_IDS returned empty or invalid response for pedal:", pedal._id);
          return;
        }

        pedal = fullPedalRes.docs[0];

        // Fetch canEdit
        const existingPedal = pedals.find(p => p._id === pedal._id);
        if (existingPedal && typeof existingPedal.canEdit !== 'undefined') {
          pedal.canEdit = existingPedal.canEdit;
        }

        // Div update with full data
        const $newPedalDiv = renderPedal(pedal, window.currentUser.role || "user");
        const $newEl = _gearCardIfCatalog(pedal, $newPedalDiv, window.currentUser.role || "user");
        // If the click target was inside a .gear-card, replace the whole card
        const $parentCard = pedalDiv.closest ? $(pedalDiv).closest('.gear-card') : $();
        ($parentCard.length ? $parentCard : pedalDiv).replaceWith($newEl);

        // Open modal after data is loaded and div is updated
        openSwal();
      })
      .catch(err => console.error("Error loading pedal:", pedal._id, err));

      return;
    }

    // Data is already complete, just open the modal
    openSwal();
  });
}

window.setupEditPedalHandler = setupEditPedalHandler;
