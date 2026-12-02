import type { Sex } from '../simulation/Beaver'

type CreateBeaverProps = {
  name: string
  sex: Sex | null
  onName: (name: string) => void
  onSex: (sex: Sex) => void
  onPlace: () => void
}

export function CreateBeaver({ name, sex, onName, onSex, onPlace }: CreateBeaverProps) {
  const ready = name.trim().length > 0 && sex !== null
  return (
    <section className="create-beaver" aria-label="Create your beaver">
      <p className="create-kicker">Your beaver</p>
      <h2 className="create-title">Meet your beaver</h2>
      <p className="create-copy">
        Maple is ready. Change the name if you like, then place them on dry ground beside the river.
      </p>
      <label className="create-label" htmlFor="beaver-name">
        Name
      </label>
      <input
        id="beaver-name"
        className="create-name"
        type="text"
        maxLength={24}
        autoComplete="off"
        spellCheck={false}
        placeholder="Name this beaver"
        value={name}
        onChange={(event) => onName(event.target.value)}
      />
      <p className="create-label" id="beaver-sex-label">
        Sex
      </p>
      <div className="create-sex" role="group" aria-labelledby="beaver-sex-label">
        <button
          type="button"
          className={`create-sex-btn ${sex === 'female' ? 'is-on' : ''}`}
          onClick={() => onSex('female')}
        >
          Female
        </button>
        <button
          type="button"
          className={`create-sex-btn ${sex === 'male' ? 'is-on' : ''}`}
          onClick={() => onSex('male')}
        >
          Male
        </button>
      </div>
      <button type="button" className="create-go" disabled={!ready} onClick={onPlace}>
        Place on the land
      </button>
    </section>
  )
}
